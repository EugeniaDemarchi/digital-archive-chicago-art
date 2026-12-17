// T35: the committed local fallback (plan §3.4, §6.3 Step C, §7). RF-73–RF-81.
// Reads public/fallback/artworks.json and its images. Every failure names the offending artwork or
// file, which guides the manual resize in §6.3 Step B.
import { describe, expect, test } from "vitest";
import { FALLBACK_IMAGES_PATH } from "../src/config.ts";
import { normalizeArtwork, normalizeDetail } from "../src/transform/normalize.ts";
import type { RawArtwork } from "../src/types.ts";
import { readJpegSize } from "../tools/fallback/jpeg.ts";
import { readRepoBytes, readRepoFile } from "./helpers/files.ts";

const JSON_FILE = "public/fallback/artworks.json";
const MAX_WIDTH = 843; // RF-79
const MAX_BYTES = 153_600; // RF-80: 150 KB
const UNKNOWN_TYPE = "Unknown type";

const snapshot: unknown = JSON.parse(await readRepoFile(JSON_FILE));
const artworks: RawArtwork[] =
  typeof snapshot === "object" && snapshot !== null && Array.isArray((snapshot as { artworks?: unknown }).artworks)
    ? (snapshot as { artworks: RawArtwork[] }).artworks
    : [];

/** How an artwork is named in a failure message. */
function label(record: RawArtwork): string {
  return `${JSON_FILE} artwork ${String(record.id)}`;
}

/** The repository path of an artwork's image, from its site-relative path. */
function imageFile(record: RawArtwork): string {
  return `public/fallback/images/${String(record.id)}.jpg`;
}

/** The messages of the artworks that fail `check`; an empty list means every artwork passes. */
function offenders(check: (record: RawArtwork) => string | null): string[] {
  return artworks.map(check).filter((message): message is string => message !== null);
}

describe(JSON_FILE, () => {
  test("has an `artworks` array", () => {
    expect(Array.isArray((snapshot as { artworks?: unknown }).artworks), `${JSON_FILE} has no artworks array`).toBe(
      true,
    );
  });

  test("RF-73: at least 24 artworks with distinct numeric ids", () => {
    const ids = artworks.map((record) => record.id);
    expect(offenders((r) => (typeof r.id === "number" ? null : `${label(r)}: id is not a number`))).toEqual([]);
    const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
    expect(repeated, "repeated ids").toEqual([]);
    expect(new Set(ids).size).toBeGreaterThanOrEqual(24);
  });

  test("RF-75: every artwork has a real type (not \"Unknown type\")", () => {
    expect(
      offenders((r) => {
        const type = normalizeArtwork(r)?.type;
        return type === undefined || type === UNKNOWN_TYPE ? `${label(r)}: no real type` : null;
      }),
    ).toEqual([]);
  });

  test("RF-74: the artworks cover at least 3 real types", () => {
    const types = new Set(artworks.map((r) => normalizeArtwork(r)?.type));
    types.delete(UNKNOWN_TYPE);
    types.delete(undefined);
    expect(types.size, `types: ${[...types].join(", ")}`).toBeGreaterThanOrEqual(3);
  });

  test('RF-76: every artwork is classified by the source as by a woman artist (`"female"` tag)', () => {
    expect(
      offenders((r) =>
        Array.isArray(r.artists_tags) && (r.artists_tags as unknown[]).includes("female")
          ? null
          : `${label(r)}: no "female" artists tag`,
      ),
    ).toEqual([]);
  });

  test("RF-77: every artwork is Open Access (CC0)", () => {
    expect(
      offenders((r) => (r.share_license_status === "CC0" ? null : `${label(r)}: not CC0`)),
    ).toEqual([]);
  });

  test("RF-81: every artwork has description, technique, dimensions, creation date and culture", () => {
    expect(
      offenders((r) => {
        const detail = normalizeDetail(r);
        const missing = (["description", "technique", "dimensions", "creationDate", "culture"] as const).filter(
          (field) => detail[field] === undefined,
        );
        return missing.length === 0 ? null : `${label(r)}: missing ${missing.join(", ")}`;
      }),
    ).toEqual([]);
  });

  test("RF-78: every artwork's image is a local path, fallback/images/<id>.jpg", () => {
    expect(
      offenders((r) => {
        const expected = `${FALLBACK_IMAGES_PATH}${String(r.id)}.jpg`;
        const actual = normalizeArtwork(r)?.imageUrl;
        return actual === expected ? null : `${label(r)}: image is ${String(actual)}, expected ${expected}`;
      }),
    ).toEqual([]);
  });
});

describe("public/fallback/images", () => {
  const files = Promise.all(
    artworks.map(async (record) => {
      try {
        return { record, bytes: await readRepoBytes(imageFile(record)) };
      } catch {
        return { record, bytes: null };
      }
    }),
  );

  test("RF-78: every artwork's image file exists", async () => {
    const missing = (await files).filter((f) => f.bytes === null).map((f) => `${imageFile(f.record)}: missing`);
    expect(missing).toEqual([]);
  });

  test("RF-79: every image is a JPEG at most 843 px wide (read from its frame header)", async () => {
    const tooWide: string[] = [];
    for (const { record, bytes } of await files) {
      if (bytes === null) continue;
      const size = readJpegSize(bytes);
      if (!size.ok) tooWide.push(`${imageFile(record)}: not a readable JPEG (${size.error})`);
      else if (size.value.width > MAX_WIDTH) tooWide.push(`${imageFile(record)}: ${size.value.width} px wide`);
    }
    expect(tooWide).toEqual([]);
  });

  test("RF-80: every image file is at most 150 KB (153,600 bytes)", async () => {
    const tooHeavy = (await files)
      .filter((f) => f.bytes !== null && f.bytes.length > MAX_BYTES)
      .map((f) => `${imageFile(f.record)}: ${f.bytes?.length} bytes`);
    expect(tooHeavy).toEqual([]);
  });
});
