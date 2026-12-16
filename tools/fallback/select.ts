// Fallback selection and download (plan §6.3 Step A). Author-time tool: `npm run fallback:select`.
// The selection logic is pure and tested (tests/select.test.ts), as are the snapshot steps
// (snapshot.ts, tests/snapshot.test.ts); fetching, file access and printing run only when this file
// is executed directly, never when a test imports it.
// "Real type" and "detail fields" reuse normalize.ts, so they mean exactly what the site displays.
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CMA_HOST } from "../../src/config.ts";
import { normalizeArtwork, normalizeDetail } from "../../src/transform/normalize.ts";
import type { RawArtwork } from "../../src/types.ts";
import { buildSnapshot, downloadImages, limitReport, type DownloadDeps } from "./snapshot.ts";

/** The fallback query (plan §6.3, §3.4). */
export const FALLBACK_QUERY = "female_artists=1&cc0=1&has_image=1&limit=1000";
const FALLBACK_QUERY_URL = `https://${CMA_HOST}/api/artworks/?${FALLBACK_QUERY}`;

/** RF-73, RF-74. */
const TARGET_COUNT = 24;
const MIN_TYPES = 3;

/** RF-79, RF-80: 843 px wide, 150 KB = 153,600 bytes (plan §6.3 Step B). */
const MAX_WIDTH = 843;
const MAX_BYTES = 153_600;

/** Same value normalize.ts uses for a record without a type (RF-25, RF-75). */
const UNKNOWN_TYPE = "Unknown type";

export type SelectResult = { ok: true; value: RawArtwork[] } | { ok: false; error: string };

/** A qualifying record, with the values the selection needs already read. */
type Candidate = { record: RawArtwork; id: number; type: string; fits: boolean; filesize: number; width: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `images.web`, if it is an object. */
function webImage(record: unknown): Record<string, unknown> | null {
  if (!isRecord(record) || !isRecord(record["images"])) return null;
  const web = record["images"]["web"];
  return isRecord(web) ? web : null;
}

/** A positive number from the API's numeric strings (`width`, `filesize`); otherwise `Infinity`. */
function sizeValue(value: unknown): number {
  const number = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(number) && number > 0 ? number : Infinity;
}

/**
 * Plan §6.3 item 2: CC0 (RF-77), tagged `"female"` (RF-76), a real type (RF-75) and all five detail
 * fields (RF-81). It also needs a web image URL to download, or RF-78 could not be met.
 */
export function qualifies(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  const record: RawArtwork = raw;
  if (record.share_license_status !== "CC0") return false;
  if (!Array.isArray(record.artists_tags) || !(record.artists_tags as unknown[]).includes("female")) return false;

  const artwork = normalizeArtwork(record);
  if (artwork === null || artwork.type === UNKNOWN_TYPE || artwork.imageUrl === undefined) return false;

  const detail = normalizeDetail(record);
  return (
    detail.description !== undefined &&
    detail.technique !== undefined &&
    detail.dimensions !== undefined &&
    detail.creationDate !== undefined &&
    detail.culture !== undefined
  );
}

/** The web image already meets RF-79 and RF-80, by the sizes the API reports. */
export function fitsLimits(raw: unknown): boolean {
  const web = webImage(raw);
  if (web === null) return false;
  return sizeValue(web["width"]) <= MAX_WIDTH && sizeValue(web["filesize"]) <= MAX_BYTES;
}

/** Qualifying records as candidates, in source order; a repeated id keeps the first (RF-73). */
function candidates(records: unknown[]): Candidate[] {
  const seen = new Set<number>();
  const result: Candidate[] = [];
  for (const raw of records) {
    if (!qualifies(raw)) continue;
    const record = raw as RawArtwork;
    const artwork = normalizeArtwork(record);
    if (artwork === null || seen.has(artwork.id)) continue;
    seen.add(artwork.id);
    const web = webImage(record);
    result.push({
      record,
      id: artwork.id,
      type: artwork.type,
      fits: fitsLimits(record),
      filesize: sizeValue(web?.["filesize"]),
      width: sizeValue(web?.["width"]),
    });
  }
  return result;
}

/** Up to `limit` candidates, taking one per type in turn (types in order of first appearance). */
function roundRobin(pool: Candidate[], limit: number): Candidate[] {
  const byType = new Map<string, Candidate[]>();
  for (const candidate of pool) {
    const group = byType.get(candidate.type);
    if (group === undefined) byType.set(candidate.type, [candidate]);
    else group.push(candidate);
  }
  const queues = [...byType.values()];
  const picked: Candidate[] = [];
  while (picked.length < limit && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next !== undefined && picked.length < limit) picked.push(next);
    }
  }
  return picked;
}

function bySize(a: Candidate, b: Candidate): number {
  return a.filesize - b.filesize || a.width - b.width;
}

/**
 * Plan §6.3 item 3: picks 24 records in two passes.
 * - First pass: records whose web image already fits, spread across types. If those cover fewer
 *   than 3 types, it leaves one slot free for each missing type.
 * - Second pass, only if the first gives fewer than 24 works or fewer than 3 types: fills the gap
 *   from the rest, a type not yet represented first, then the smallest image (by file size, then width).
 * Fails when fewer than 24 records qualify, or they cover fewer than 3 types (RF-73, RF-74).
 */
export function selectFallback(records: unknown[]): SelectResult {
  const pool = candidates(records);
  if (pool.length < TARGET_COUNT) {
    return { ok: false, error: `only ${pool.length} records qualify; at least ${TARGET_COUNT} are needed (RF-73)` };
  }
  const allTypes = new Set(pool.map((c) => c.type));
  if (allTypes.size < MIN_TYPES) {
    return {
      ok: false,
      error: `qualifying records cover only ${allTypes.size} types; at least ${MIN_TYPES} are needed (RF-74)`,
    };
  }

  const fitting = pool.filter((c) => c.fits);
  const missingTypes = Math.max(0, MIN_TYPES - new Set(fitting.map((c) => c.type)).size);
  const picked = roundRobin(fitting, TARGET_COUNT - missingTypes);

  const pickedTypes = new Set(picked.map((c) => c.type));
  const rest = pool.filter((c) => !picked.includes(c)).sort(bySize);
  // The free slots left by the first pass go to missing types first, so 3 types are reached by 24.
  while (picked.length < TARGET_COUNT) {
    const index = Math.max(0, rest.findIndex((c) => !pickedTypes.has(c.type)));
    const [next] = rest.splice(index, 1);
    if (next === undefined) break;
    picked.push(next);
    pickedTypes.add(next.type);
  }

  return { ok: true, value: picked.map((c) => c.record) };
}

/** Output locations, resolved from this file so the script works from any directory. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const IMAGES_DIR = resolve(REPO_ROOT, "public/fallback/images");
const JSON_FILE = resolve(REPO_ROOT, "public/fallback/artworks.json");

const fileDeps: DownloadDeps = {
  fetch: (url) => fetch(url),
  exists: (path) => access(path).then(
    () => true,
    () => false,
  ),
  writeNew: (path, bytes) => writeFile(path, bytes, { flag: "wx" }), // "wx": fails if the file exists
};

/**
 * Fetches the fallback query, prints the selection, downloads the images (never overwriting), writes
 * `artworks.json` and prints the images that still exceed a limit (§6.3 Step A). If any download
 * fails, the JSON is not written, so it never points at a missing image; running again retries only
 * the missing files.
 */
async function main(): Promise<void> {
  const response = await fetch(FALLBACK_QUERY_URL);
  if (!response.ok) {
    console.error(`Request failed: HTTP ${response.status} for ${FALLBACK_QUERY_URL}`);
    process.exitCode = 1;
    return;
  }
  const body: unknown = await response.json();
  const data = isRecord(body) ? body["data"] : undefined;
  if (!Array.isArray(data)) {
    console.error("Malformed response: no `data` array.");
    process.exitCode = 1;
    return;
  }

  const result = selectFallback(data as unknown[]);
  if (!result.ok) {
    console.error(`Selection aborted: ${result.error}`);
    process.exitCode = 1;
    return;
  }

  const selection = result.value;
  const types = new Set(selection.map((r) => normalizeArtwork(r)?.type));
  console.log(`Selected ${selection.length} of ${data.length} records, across ${types.size} types:`);
  for (const record of selection) {
    const note = fitsLimits(record) ? "fits" : "needs resize";
    console.log(`  ${String(record.id).padEnd(8)} ${String(record.type).padEnd(28)} ${note}`);
  }

  await mkdir(IMAGES_DIR, { recursive: true });
  const download = await downloadImages(selection, IMAGES_DIR, fileDeps);
  console.log(`\nImages: ${download.downloaded.length} downloaded, ${download.kept.length} already present (kept).`);
  if (download.failed.length > 0) {
    for (const { id, reason } of download.failed) console.error(`  ${id}: download failed (${reason})`);
    console.error("artworks.json was not written. Run again to retry the missing images.");
    process.exitCode = 1;
    return;
  }

  const generatedAt = new Date().toISOString().slice(0, 10);
  await writeFile(JSON_FILE, `${JSON.stringify(buildSnapshot(selection, generatedAt, FALLBACK_QUERY), null, 2)}\n`);
  console.log(`Wrote public/fallback/artworks.json (${selection.length} artworks).`);

  const files = await Promise.all(
    selection.map(async (record) => {
      const id = record.id as number;
      return { id, bytes: await readFile(resolve(IMAGES_DIR, `${id}.jpg`)) };
    }),
  );
  const report = limitReport(files);
  if (report.length === 0) {
    console.log("\nEvery image is within the limits (≤ 843 px wide, ≤ 153,600 bytes).");
    return;
  }
  console.log(`\n${report.length} images exceed a limit (≤ 843 px wide, ≤ 153,600 bytes); resize by hand (§6.3 Step B):`);
  for (const entry of report) {
    const detail = "error" in entry ? `not a readable JPEG: ${entry.error}` : `${entry.width} px wide`;
    console.log(`  public/fallback/images/${entry.id}.jpg  ${detail}, ${entry.bytes} bytes`);
  }
}

if (import.meta.main) await main();
