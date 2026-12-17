// T12–T13: gallery list parsing, categories, search and category filter (plan §5, §3.3).
import { describe, expect, test } from "vitest";
import {
  ALL_CATEGORIES,
  filterArtworks,
  getCategories,
  keepOrResetCategory,
  parseGalleryList,
} from "../src/transform/collection.ts";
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

// T13: categories, search and category filter.
function art(id: number, title: string, artist: string, type: string): Artwork {
  return { id, title, artist, type, altText: `${title} by ${artist}` };
}

const live: Artwork[] = [
  art(1, "Basket of Plums", "Anne Vallayer-Coster", "Painting"),
  art(2, "Young Woman Sewing", "Mary Cassatt", "Drawing"),
  art(3, "The Cradle", "Berthe Morisot", "Painting"),
  art(4, "Untitled", "Unknown artist", "Unknown type"),
];

const fallback: Artwork[] = [
  art(10, "Vase", "Maria Martinez", "Ceramic"),
  art(11, "Study of Plums", "Rachel Ruysch", "Painting"),
];

describe("getCategories", () => {
  test("RF-27: distinct types in order of first appearance, including Unknown type when present", () => {
    expect(getCategories(live)).toEqual(["Painting", "Drawing", "Unknown type"]);
  });

  test('RF-27: "Unknown type" is not offered when every artwork has a type', () => {
    expect(getCategories(live.slice(0, 3))).toEqual(["Painting", "Drawing"]);
    expect(getCategories([])).toEqual([]);
  });

  test('RF-27: "All" is never one of the categories (the renderer adds it)', () => {
    expect(getCategories(live)).not.toContain(ALL_CATEGORIES);
    expect(ALL_CATEGORIES).toBe("All");
  });
});

describe("filterArtworks", () => {
  test("RF-38: no search and All returns the whole list, in order", () => {
    expect(filterArtworks(live, "", ALL_CATEGORIES)).toEqual(live);
    expect(filterArtworks(live, "   ", ALL_CATEGORIES)).toEqual(live);
  });

  test("RF-38: search matches title or artist, case-insensitive, ignoring surrounding spaces", () => {
    expect(filterArtworks(live, "  PLUMS ", ALL_CATEGORIES).map((a) => a.id)).toEqual([1]);
    expect(filterArtworks(live, "morisot", ALL_CATEGORIES).map((a) => a.id)).toEqual([3]);
    expect(filterArtworks(live, "painting", ALL_CATEGORIES)).toEqual([]);
  });

  test("RF-38: the category filter keeps only artworks of that type", () => {
    expect(filterArtworks(live, "", "Painting").map((a) => a.id)).toEqual([1, 3]);
    expect(filterArtworks(live, "", "Unknown type").map((a) => a.id)).toEqual([4]);
  });

  test("RF-38: search and category combine, and work the same on the fallback list", () => {
    expect(filterArtworks(live, "the", "Painting").map((a) => a.id)).toEqual([3]);
    expect(filterArtworks(fallback, "plums", "Painting").map((a) => a.id)).toEqual([11]);
    expect(filterArtworks(fallback, "", "Ceramic").map((a) => a.id)).toEqual([10]);
  });

  test("RF-38: the input list is not modified", () => {
    const copy = [...live];
    filterArtworks(live, "plums", "Painting");
    expect(live).toEqual(copy);
  });
});

describe("keepOrResetCategory", () => {
  test("RF-53: a category that exists in the new list is kept", () => {
    expect(keepOrResetCategory("Painting", live)).toBe("Painting");
    expect(keepOrResetCategory(ALL_CATEGORIES, live)).toBe(ALL_CATEGORIES);
  });

  test('RF-54: a category missing from the new list falls back to "All"', () => {
    expect(keepOrResetCategory("Ceramic", live)).toBe(ALL_CATEGORIES);
    expect(keepOrResetCategory("Unknown type", fallback)).toBe(ALL_CATEGORIES);
  });
});
