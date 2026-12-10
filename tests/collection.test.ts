// T12: parse and clean a gallery list body (plan §5, RF-6, RF-18–RF-22).
import { describe, expect, test } from "vitest";
import { parseGalleryList } from "../src/transform/collection.ts";
import type { Artwork, Result } from "../src/types.ts";
import { recordWith } from "./fixtures/cma-records.ts";

/** `n` valid records with ids 1…n and distinct titles. */
function records(n: number): unknown[] {
  return Array.from({ length: n }, (_, i) => recordWith({ id: i + 1, title: `Work ${i + 1}` }));
}

function artworks(result: Result<Artwork[]>): Artwork[] {
  if (!result.ok) throw new Error(`expected ok, got ${result.failure.kind}`);
  return result.value;
}

describe("parseGalleryList", () => {
  test("RF-6: 12 valid artworks ⇒ those 12 are returned, in order", () => {
    const list = artworks(parseGalleryList({ info: { total: 12 }, data: records(12) }));
    expect(list).toHaveLength(12);
    expect(list.map((a) => a.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  test("RF-6: a single valid artwork is enough to succeed", () => {
    expect(artworks(parseGalleryList({ data: records(1) }))).toHaveLength(1);
  });

  test("RF-6: every returned artwork is normalized", () => {
    const [first] = artworks(parseGalleryList({ data: [recordWith({ id: 5, title: "   " })] }));
    expect(first?.title).toBe("Untitled");
    expect(first?.altText).toBe("Untitled by Anne Vallayer-Coster");
  });

  test("RF-18: a body without a data array is malformed data", () => {
    const bodies: unknown[] = [
      null,
      "text",
      42,
      [],
      records(3),
      {},
      { data: null },
      { data: {} },
      { data: "artworks" },
      { artworks: records(3) },
    ];
    for (const body of bodies) {
      expect(parseGalleryList(body)).toEqual({ ok: false, failure: { kind: "malformed-data" } });
    }
  });

  test("RF-19: an empty list is no artworks", () => {
    expect(parseGalleryList({ data: [] })).toEqual({ ok: false, failure: { kind: "no-artworks" } });
  });

  test("RF-20: a readable list where none has an id is no artworks, not malformed data", () => {
    const body = { data: [recordWith({ id: undefined }), recordWith({ id: "7" }), null, "x"] };
    expect(parseGalleryList(body)).toEqual({ ok: false, failure: { kind: "no-artworks" } });
  });

  test("RF-21: records without an id are discarded and the rest are kept", () => {
    const body = { data: [recordWith({ id: undefined }), ...records(2), recordWith({ id: null })] };
    expect(artworks(parseGalleryList(body)).map((a) => a.id)).toEqual([1, 2]);
  });

  test("RF-22: duplicate ids keep only the first occurrence", () => {
    const body = {
      data: [
        recordWith({ id: 1, title: "First" }),
        recordWith({ id: 2, title: "Other" }),
        recordWith({ id: 1, title: "Second" }),
        recordWith({ id: 1, title: "Third" }),
      ],
    };
    const list = artworks(parseGalleryList(body));
    expect(list.map((a) => [a.id, a.title])).toEqual([
      [1, "First"],
      [2, "Other"],
    ]);
  });
});
