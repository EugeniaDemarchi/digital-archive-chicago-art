// Fallback snapshot (plan §3.4, §6.3 Step A items 4–6): JSON records, image download, limit report.
// Pure except `downloadImages`, whose fetch and file access are injected so tests run without disk or
// network. `select.ts` wires them to the real ones.
import { FALLBACK_IMAGES_PATH } from "../../src/config.ts";
import type { RawArtwork } from "../../src/types.ts";
import { readJpegSize } from "./jpeg.ts";

/** RF-79, RF-80: 843 px wide, 150 KB = 153,600 bytes (plan §6.3 Step B). */
const MAX_WIDTH = 843;
const MAX_BYTES = 153_600;

/** The raw CMA fields the fallback keeps, in the order of the §3.4 example. */
const SNAPSHOT_FIELDS = [
  "id",
  "accession_number",
  "title",
  "type",
  "technique",
  "creators",
  "culture",
  "creation_date",
  "measurements",
  "description",
  "share_license_status",
  "artists_tags",
] as const;

/** The keys kept from each creator (§3.4). */
const CREATOR_FIELDS = ["description", "role"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Copies the listed keys that the source has; a missing key is left out. */
function pick(source: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    if (key in source) result[key] = source[key];
  }
  return result;
}

/** `images.web.url` of a raw record: the image to download. */
function sourceImageUrl(raw: unknown): string | null {
  if (!isRecord(raw) || !isRecord(raw["images"])) return null;
  const web = raw["images"]["web"];
  return isRecord(web) && typeof web["url"] === "string" ? web["url"] : null;
}

/** Site-relative path of a fallback image (RF-78, §3.4). */
function localImagePath(id: unknown): string {
  return `${FALLBACK_IMAGES_PATH}${String(id)}.jpg`;
}

/**
 * One fallback record (§3.4): the raw CMA fields with the same names and types, creators reduced to
 * description and role, the image pointing at the local file, and its source kept in `source_image_url`.
 * No image width, height or file size: those change with a manual resize.
 */
export function toSnapshotRecord(raw: unknown): RawArtwork {
  if (!isRecord(raw)) return {};
  const record: RawArtwork = pick(raw, SNAPSHOT_FIELDS);
  if (Array.isArray(record.creators)) {
    record.creators = (record.creators as unknown[])
      .filter(isRecord)
      .map((creator) => pick(creator, CREATOR_FIELDS));
  }
  record.images = { web: { url: localImagePath(raw["id"]) } };
  const source = sourceImageUrl(raw);
  if (source !== null) record.source_image_url = source;
  return record;
}

/** The content of `public/fallback/artworks.json` (§3.4). */
export function buildSnapshot(records: unknown[], generatedAt: string, query: string): Record<string, unknown> {
  return { schemaVersion: 1, generatedAt, query, artworks: records.map(toSnapshotRecord) };
}

/** File and network access for `downloadImages`. Paths are as given; the caller chooses the folder. */
export type DownloadDeps = {
  fetch: (url: string) => Promise<Response>;
  exists: (path: string) => Promise<boolean>;
  /** Writes a new file; must fail rather than overwrite an existing one. */
  writeNew: (path: string, bytes: Uint8Array) => Promise<void>;
};

export type DownloadResult = {
  downloaded: number[];
  /** Already on disk, so left untouched: running again cannot undo a manual resize (§6.3 item 4). */
  kept: number[];
  failed: { id: number; reason: string }[];
};

/** Downloads each record's web image, unchanged, to `<dir>/<id>.jpg`, one at a time. Never overwrites. */
export async function downloadImages(records: unknown[], dir: string, deps: DownloadDeps): Promise<DownloadResult> {
  const result: DownloadResult = { downloaded: [], kept: [], failed: [] };
  for (const raw of records) {
    if (!isRecord(raw) || typeof raw["id"] !== "number") continue;
    const id = raw["id"];
    const path = `${dir}/${id}.jpg`;
    if (await deps.exists(path)) {
      result.kept.push(id);
      continue;
    }
    const url = sourceImageUrl(raw);
    if (url === null) {
      result.failed.push({ id, reason: "no web image URL" });
      continue;
    }
    try {
      const response = await deps.fetch(url);
      if (!response.ok) {
        result.failed.push({ id, reason: `HTTP ${response.status}` });
        continue;
      }
      await deps.writeNew(path, new Uint8Array(await response.arrayBuffer()));
      result.downloaded.push(id);
    } catch (error) {
      result.failed.push({ id, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return result;
}

export type LimitEntry =
  | { id: number; width: number; bytes: number }
  | { id: number; bytes: number; error: string };

/** The images that exceed RF-79 or RF-80, or are not readable JPEGs, measured from the files themselves. */
export function limitReport(files: { id: number; bytes: Uint8Array }[]): LimitEntry[] {
  const report: LimitEntry[] = [];
  for (const { id, bytes } of files) {
    const size = readJpegSize(bytes);
    if (!size.ok) {
      report.push({ id, bytes: bytes.length, error: size.error });
    } else if (size.value.width > MAX_WIDTH || bytes.length > MAX_BYTES) {
      report.push({ id, width: size.value.width, bytes: bytes.length });
    }
  }
  return report;
}
