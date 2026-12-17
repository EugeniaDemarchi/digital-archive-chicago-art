// T33: fallback download and JSON output (plan §3.4, §6.3 Step A items 4–6). RF-78, RF-79/RF-80 (report).
import { describe, expect, test } from "vitest";
import {
  buildSnapshot,
  downloadImages,
  limitReport,
  toSnapshotRecord,
  type DownloadDeps,
} from "../tools/fallback/snapshot.ts";
import { FALLBACK_QUERY } from "../tools/fallback/select.ts";
import { normalizeArtwork, normalizeDetail } from "../src/transform/normalize.ts";
import { completeRecord, recordWith } from "./fixtures/cma-records.ts";

const SOURCE_URL = "https://openaccess-cdn.clevelandart.org/1971.47/1971.47_web.jpg";

/** A minimal JPEG (SOI + baseline frame header) of the given width, padded to `size` bytes. */
function jpegBytes(width: number, size = 2_000): Uint8Array<ArrayBuffer> {
  const header = [0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0x01, 0x00, width >> 8, width & 0xff, 1, 1, 0x11, 0];
  const bytes = new Uint8Array(Math.max(size, header.length));
  bytes.set(header);
  return bytes;
}

/** In-memory file system and CDN for `downloadImages`. */
function fakeDeps(existing: Record<string, Uint8Array>, remote: Record<string, Response | Error>) {
  const files = new Map(Object.entries(existing));
  const fetched: string[] = [];
  const deps: DownloadDeps = {
    fetch: async (url) => {
      fetched.push(url);
      const answer = remote[url];
      if (answer === undefined || answer instanceof Error) throw answer ?? new Error("no route");
      return answer;
    },
    exists: async (path) => files.has(path),
    writeNew: async (path, bytes) => {
      if (files.has(path)) throw new Error(`EEXIST: ${path}`);
      files.set(path, bytes);
    },
  };
  return { deps, files, fetched };
}

function imageRecord(id: number, url: string): unknown {
  return recordWith({ id, images: { web: { url, width: "800", filesize: "1000" } } });
}

describe("toSnapshotRecord", () => {
  test("§3.4: keeps the raw CMA fields, points the image at the local file and keeps its source", () => {
    expect(toSnapshotRecord(completeRecord)).toEqual({
      id: 146148,
      accession_number: "1971.47",
      title: "Basket of Plums",
      type: "Painting",
      technique: "oil on canvas",
      creators: [
        { description: "Anne Vallayer-Coster (French, 1744–1818)", role: "artist" },
        { description: "Second Creator (American, 1900–1980)", role: "artist" },
      ],
      culture: ["France"],
      creation_date: "1769",
      measurements: "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)",
      description: "A still life.",
      share_license_status: "CC0",
      artists_tags: ["female"],
      images: { web: { url: "fallback/images/146148.jpg" } },
      source_image_url: SOURCE_URL,
    });
  });

  test("§3.4: stores no image width, height or file size, and drops keys outside the format", () => {
    const raw = recordWith({
      tombstone: "long text",
      images: { web: { url: SOURCE_URL, width: "786", height: "600", filesize: "120000" }, print: { url: "p" } },
      creators: [{ description: "Anne Vallayer-Coster (French, 1744–1818)", role: "artist", biography: "…" }],
    });
    const snapshot = toSnapshotRecord(raw);
    expect(snapshot).not.toHaveProperty("tombstone");
    expect(snapshot["images"]).toEqual({ web: { url: "fallback/images/146148.jpg" } });
    expect(snapshot["creators"]).toEqual([{ description: "Anne Vallayer-Coster (French, 1744–1818)", role: "artist" }]);
  });

  test("a field missing from the source record is left out, not invented", () => {
    expect(toSnapshotRecord(recordWith({ accession_number: undefined }))).not.toHaveProperty("accession_number");
  });

  test("RF-78: the site reads the snapshot as the same artwork, with the local image", () => {
    const snapshot = toSnapshotRecord(completeRecord);
    const { imageUrl: _source, ...card } = normalizeArtwork(completeRecord)!;
    expect(normalizeArtwork(snapshot)).toEqual({ ...card, imageUrl: "fallback/images/146148.jpg" });
    expect(normalizeDetail(snapshot)).toEqual(normalizeDetail(completeRecord));
  });
});

describe("buildSnapshot", () => {
  test("§3.4: schema version, generation date, query and the artworks in selection order", () => {
    const second = recordWith({ id: 7 });
    const json = buildSnapshot([completeRecord, second], "2026-12-16", FALLBACK_QUERY);
    expect(json).toEqual({
      schemaVersion: 1,
      generatedAt: "2026-12-16",
      query: FALLBACK_QUERY,
      artworks: [toSnapshotRecord(completeRecord), toSnapshotRecord(second)],
    });
  });
});

describe("downloadImages", () => {
  const dir = "public/fallback/images";

  test("downloads each missing image unchanged to <dir>/<id>.jpg", async () => {
    const bytes = jpegBytes(800);
    const { deps, files } = fakeDeps({}, { "https://cdn.test/1.jpg": new Response(bytes) });
    const result = await downloadImages([imageRecord(1, "https://cdn.test/1.jpg")], dir, deps);
    expect(result).toEqual({ downloaded: [1], kept: [], failed: [] });
    expect(files.get(`${dir}/1.jpg`)).toEqual(bytes);
  });

  test("never overwrites an existing image, and does not even request it", async () => {
    const resized = jpegBytes(843);
    const { deps, files, fetched } = fakeDeps(
      { [`${dir}/1.jpg`]: resized },
      { "https://cdn.test/1.jpg": new Response(jpegBytes(1200)) },
    );
    const result = await downloadImages([imageRecord(1, "https://cdn.test/1.jpg")], dir, deps);
    expect(result).toEqual({ downloaded: [], kept: [1], failed: [] });
    expect(fetched).toEqual([]);
    expect(files.get(`${dir}/1.jpg`)).toBe(resized);
  });

  test("an HTTP error or a network failure is reported per image and writes nothing", async () => {
    const { deps, files } = fakeDeps(
      {},
      {
        "https://cdn.test/1.jpg": new Response("denied", { status: 403 }),
        "https://cdn.test/2.jpg": new Error("socket hang up"),
        "https://cdn.test/3.jpg": new Response(jpegBytes(500)),
      },
    );
    const records = [1, 2, 3].map((id) => imageRecord(id, `https://cdn.test/${id}.jpg`));
    const result = await downloadImages(records, dir, deps);
    expect(result.downloaded).toEqual([3]);
    expect(result.failed).toEqual([
      { id: 1, reason: "HTTP 403" },
      { id: 2, reason: "socket hang up" },
    ]);
    expect([...files.keys()]).toEqual([`${dir}/3.jpg`]);
  });
});

describe("limitReport", () => {
  test("images within both limits (843 px, 153,600 bytes; inclusive) are not reported", () => {
    expect(limitReport([{ id: 1, bytes: jpegBytes(843, 153_600) }])).toEqual([]);
  });

  test("RF-79/RF-80: reports an image that is too wide or too heavy, with its width and size from the file", () => {
    expect(
      limitReport([
        { id: 1, bytes: jpegBytes(844, 1_000) },
        { id: 2, bytes: jpegBytes(600, 153_601) },
        { id: 3, bytes: jpegBytes(500, 1_000) },
      ]),
    ).toEqual([
      { id: 1, width: 844, bytes: 1_000 },
      { id: 2, width: 600, bytes: 153_601 },
    ]);
  });

  test("a file that is not a readable JPEG is reported with the parser's error", () => {
    const [entry] = limitReport([{ id: 9, bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) }]);
    expect(entry).toMatchObject({ id: 9, bytes: 4 });
    expect(entry).toHaveProperty("error");
  });
});
