// T41: main.ts wiring (plan §2, §6.4, D22). main.ts touches the DOM at load, so it cannot be imported in
// Node (D7, no jsdom): its wiring is checked statically, and the "render only on change" decisions are
// pure view functions tested here.
import { describe, expect, test } from "vitest";
import { initialState, reduce } from "../src/state/gallery-state.ts";
import type { AppState } from "../src/state/gallery-state.ts";
import { detailView, filtersView, galleryView, sameView } from "../src/transform/view.ts";
import type { Artwork } from "../src/types.ts";
import { readRepoFile } from "./helpers/files.ts";

const main = await readRepoFile("src/main.ts");

const painting: Artwork = { id: 1, title: "Basket of Plums", artist: "Anne Vallayer-Coster", type: "Painting", altText: "a" };
const drawing: Artwork = { id: 2, title: "Study", artist: "Mary Cassatt", type: "Drawing", altText: "b" };
const live: AppState = reduce(initialState, { type: "live-loaded", artworks: [painting, drawing] });
const fallback: AppState = reduce(initialState, {
  type: "fallback-loaded",
  artworks: [painting, drawing],
  failure: { kind: "offline" },
});

describe("main.ts wiring", () => {
  test("RF-5: main.ts holds no Art Institute of Chicago code", () => {
    expect(main).not.toContain("artic.edu");
    expect(main).not.toContain("NetworkError");
    expect(main).not.toMatch(/image_id|artwork_type_title|API_URL/);
  });

  test("RF-5: main.ts builds the real request deps (plan §6.4)", () => {
    expect(main).toMatch(/window\.fetch/);
    expect(main).toMatch(/navigator\.onLine/);
    expect(main).toMatch(/TIMEOUT_MS/);
  });

  test("RF-46: activating Retry calls the controller's retry", () => {
    expect(main).toMatch(/retryButton\.addEventListener\(\s*"click"[^;]*controller\.retry\(\)/s);
  });

  test("the close button and the overlay close the detail through the controller", () => {
    expect(main).toMatch(/closeModalButton\.addEventListener\(\s*"click"[^;]*controller\.closeDetail/s);
    expect(main).toMatch(/modalOverlay\.addEventListener\(\s*"click"[^;]*controller\.closeDetail/s);
  });

  test("main.ts starts the controller once", () => {
    expect(main.match(/controller\.start\(\)/g) ?? []).toHaveLength(1);
  });
});

describe("sameView", () => {
  test("equal plain data is the same view; any changed field is not", () => {
    expect(sameView(galleryView(live), galleryView(live))).toBe(true);
    expect(sameView({ a: [1, { b: "x" }], c: null }, { a: [1, { b: "x" }], c: null })).toBe(true);
    expect(sameView({ a: [1, { b: "x" }] }, { a: [1, { b: "y" }] })).toBe(false);
    expect(sameView({ a: [1] }, { a: [1, 2] })).toBe(false);
    expect(sameView({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameView(null, { a: 1 })).toBe(false);
  });

  test("RF-67: opening or closing the detail leaves the gallery view unchanged, so images do not reload", () => {
    const opened = reduce(live, { type: "detail-opened", artwork: painting });
    expect(sameView(galleryView(live), galleryView(opened))).toBe(true);
    expect(sameView(galleryView(opened), galleryView(reduce(opened, { type: "detail-closed" })))).toBe(true);
  });

  test("RF-48: starting a retry leaves the gallery view unchanged", () => {
    expect(sameView(galleryView(fallback), galleryView(reduce(fallback, { type: "retry-started" })))).toBe(true);
  });

  test("RF-38: a search that changes the cards changes the gallery view", () => {
    const searched = reduce(live, { type: "search-changed", search: "cassatt" });
    expect(sameView(galleryView(live), galleryView(searched))).toBe(false);
  });

  test("RF-69: the detail view changes when details load, and not on a search", () => {
    const opened = reduce(live, { type: "detail-opened", artwork: painting });
    const request = opened.detailRequest;
    const loaded = reduce(opened, { type: "detail-loaded", request, detail: { technique: "oil" } });
    expect(sameView(detailView(opened), detailView(loaded))).toBe(false);
    expect(sameView(detailView(loaded), detailView(reduce(loaded, { type: "search-changed", search: "x" })))).toBe(true);
  });
});

describe("filtersView", () => {
  test("no category buttons before a list is shown, as before the change", () => {
    expect(filtersView(initialState)).toBeNull();
    expect(filtersView(reduce(initialState, { type: "fallback-unavailable", failure: { kind: "offline" } }))).toBeNull();
  });

  test("RF-38: the categories of the shown list and the selected category, live or fallback", () => {
    expect(filtersView(live)).toEqual({ categories: ["Painting", "Drawing"], selected: "All" });
    const selected = reduce(fallback, { type: "category-selected", category: "Drawing" });
    expect(filtersView(selected)).toEqual({ categories: ["Painting", "Drawing"], selected: "Drawing" });
  });

  test("RF-38: a search, a retry or the detail do not change the filters view, so focus is kept", () => {
    const base = filtersView(fallback);
    expect(sameView(base, filtersView(reduce(fallback, { type: "search-changed", search: "x" })))).toBe(true);
    expect(sameView(base, filtersView(reduce(fallback, { type: "retry-started" })))).toBe(true);
    expect(sameView(base, filtersView(reduce(fallback, { type: "detail-opened", artwork: painting })))).toBe(true);
  });
});
