// T32: fallback selection logic (plan §6.3 Step A, items 2–3). RF-73–RF-77, RF-81 (selection).
import { describe, expect, test } from "vitest";
import { fitsLimits, qualifies, selectFallback } from "../tools/fallback/select.ts";
import type { RawArtwork } from "../src/types.ts";
import { completeRecord, recordWith } from "./fixtures/cma-records.ts";

/** A qualifying record with the given id, type and web image size (strings, as the API sends them). */
function record(id: number, type: string, width: number, filesize: number): unknown {
  return recordWith({
    id,
    type,
    images: { web: { url: `https://example.test/${id}.jpg`, width: String(width), filesize: String(filesize) } },
  });
}

const fit = (id: number, type: string, filesize = 100_000): unknown => record(id, type, 800, filesize);
const big = (id: number, type: string, filesize = 400_000): unknown => record(id, type, 1200, filesize);

function range(from: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => from + i);
}

function ids(selected: RawArtwork[]): unknown[] {
  return selected.map((r) => r.id);
}

function types(selected: RawArtwork[]): Set<unknown> {
  return new Set(selected.map((r) => r.type));
}

function selected(records: unknown[]): RawArtwork[] {
  const result = selectFallback(records);
  if (!result.ok) throw new Error(`expected a selection, got: ${result.error}`);
  return result.value;
}

describe("qualifies", () => {
  test("a complete CC0 record by a woman artist with a real type and all detail fields qualifies", () => {
    expect(qualifies(completeRecord)).toBe(true);
  });

  test("RF-77: a record that is not CC0 does not qualify", () => {
    expect(qualifies(recordWith({ share_license_status: "Copyrighted" }))).toBe(false);
    expect(qualifies(recordWith({ share_license_status: undefined }))).toBe(false);
  });

  test('RF-76: a record without the "female" artists tag does not qualify', () => {
    expect(qualifies(recordWith({ artists_tags: [] }))).toBe(false);
    expect(qualifies(recordWith({ artists_tags: undefined }))).toBe(false);
  });

  test('RF-75: a record without a real type ("Unknown type" after normalizing) does not qualify', () => {
    expect(qualifies(recordWith({ type: undefined }))).toBe(false);
    expect(qualifies(recordWith({ type: "   " }))).toBe(false);
  });

  test("RF-81: a record missing any of the five detail fields does not qualify", () => {
    for (const field of ["description", "technique", "measurements", "creation_date", "culture"]) {
      expect(qualifies(recordWith({ [field]: undefined })), field).toBe(false);
    }
    expect(qualifies(recordWith({ culture: [] }))).toBe(false);
    expect(qualifies(recordWith({ description: "<em> </em>" }))).toBe(false);
  });

  test("a record without a numeric id or without a web image URL does not qualify", () => {
    expect(qualifies(recordWith({ id: "146148" }))).toBe(false);
    expect(qualifies(recordWith({ images: undefined }))).toBe(false);
    expect(qualifies(recordWith({ images: { web: { width: "800", filesize: "1000" } } }))).toBe(false);
  });
});

describe("fitsLimits", () => {
  test("reads width and filesize from the API's strings; the limits are inclusive", () => {
    expect(fitsLimits(record(1, "Painting", 843, 153_600))).toBe(true);
    expect(fitsLimits(record(1, "Painting", 844, 1_000))).toBe(false);
    expect(fitsLimits(record(1, "Painting", 500, 153_601))).toBe(false);
  });

  test("an image with an unreadable size does not count as fitting", () => {
    expect(fitsLimits(recordWith({ images: { web: { url: "x.jpg" } } }))).toBe(false);
    expect(fitsLimits(recordWith({ images: { web: { url: "x.jpg", width: "wide", filesize: "1" } } }))).toBe(false);
  });
});

describe("selectFallback", () => {
  test("RF-73: aborts with an error when fewer than 24 records qualify", () => {
    const records = range(1, 23).map((id) => fit(id, ["Painting", "Drawing", "Print"][id % 3]!));
    records.push(recordWith({ id: 99, share_license_status: "Copyrighted" }));
    const result = selectFallback(records);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/23/);
  });

  test("RF-73: a repeated id counts once", () => {
    const records = range(1, 23).map((id) => fit(id, ["Painting", "Drawing", "Print"][id % 3]!));
    records.push(fit(1, "Painting"));
    expect(selectFallback(records).ok).toBe(false);
  });

  test("picks exactly 24 distinct ids, skipping records that do not qualify", () => {
    const records = [
      recordWith({ id: 500, share_license_status: "Copyrighted" }),
      ...range(1, 40).map((id) => fit(id, ["Painting", "Drawing", "Print"][id % 3]!)),
    ];
    const picked = selected(records);
    expect(picked).toHaveLength(24);
    expect(new Set(ids(picked)).size).toBe(24);
    expect(ids(picked)).not.toContain(500);
  });

  test("first pass: when 24 fitting records cover ≥ 3 types, only fitting records are picked", () => {
    const records = [
      ...range(1, 30).map((id) => fit(id, ["Painting", "Drawing", "Print"][id % 3]!)),
      ...range(100, 5).map((id) => big(id, "Sculpture", 1_000)),
    ];
    const picked = selected(records);
    expect(picked.every(fitsLimits)).toBe(true);
    expect(types(picked)).toEqual(new Set(["Painting", "Drawing", "Print"]));
  });

  test("first pass spreads across types instead of taking the first 24 in order", () => {
    const records = [
      ...range(1, 30).map((id) => fit(id, "Painting")),
      ...range(100, 3).map((id) => fit(id, "Drawing")),
      ...range(200, 3).map((id) => fit(id, "Print")),
    ];
    const picked = selected(records);
    const count = (type: string): number => picked.filter((r) => r.type === type).length;
    expect(count("Drawing")).toBe(3);
    expect(count("Print")).toBe(3);
    expect(count("Painting")).toBe(18);
  });

  test("second pass: with fewer than 24 fitting records, all of them are kept and the smallest of the rest fill the gap", () => {
    const fitting = range(1, 19).map((id) => fit(id, ["Painting", "Drawing", "Print"][id % 3]!));
    const oversized = [
      big(101, "Painting", 900_000),
      big(102, "Painting", 200_000),
      big(103, "Drawing", 300_000),
      big(104, "Print", 250_000),
      big(105, "Print", 800_000),
      big(106, "Drawing", 210_000),
      big(107, "Painting", 260_000),
    ];
    const picked = selected([...oversized, ...fitting]);
    expect(picked).toHaveLength(24);
    expect(ids(picked)).toEqual(expect.arrayContaining(range(1, 19)));
    expect(ids(picked).filter((id) => (id as number) > 100).sort()).toEqual([102, 103, 104, 106, 107]);
  });

  test("second pass: types not yet represented come before smaller images (RF-74)", () => {
    const records = [
      ...range(1, 30).map((id) => fit(id, "Painting")),
      big(101, "Painting", 160_000),
      big(102, "Drawing", 700_000),
      big(103, "Textile", 900_000),
    ];
    const picked = selected(records);
    expect(picked).toHaveLength(24);
    expect(types(picked)).toEqual(new Set(["Painting", "Drawing", "Textile"]));
    expect(ids(picked)).toEqual(expect.arrayContaining([102, 103]));
    expect(ids(picked)).not.toContain(101);
  });

  test("RF-74: aborts with an error when the qualifying records cover fewer than 3 types", () => {
    const records = range(1, 30).map((id) => fit(id, id % 2 === 0 ? "Painting" : "Drawing"));
    const result = selectFallback(records);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/type/i);
  });

  test("the selection is deterministic for the same input", () => {
    const records = [
      ...range(1, 15).map((id) => fit(id, ["Painting", "Drawing"][id % 2]!)),
      ...range(100, 15).map((id) => big(id, ["Print", "Textile", "Painting"][id % 3]!, 200_000 + id)),
    ];
    expect(ids(selected(records))).toEqual(ids(selected(records)));
  });
});
