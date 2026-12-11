// T21: gallery reducer, initial load (plan §3.3, §5, D6).
import { describe, expect, test } from "vitest";
import { initialState, reduce } from "../src/state/gallery-state.ts";
import type { AppState } from "../src/state/gallery-state.ts";
import type { Artwork, Failure } from "../src/types.ts";

const artwork = (id: number, title: string): Artwork => ({
  id,
  title,
  artist: "Anne Vallayer-Coster",
  type: "Painting",
  altText: `${title} by Anne Vallayer-Coster`,
});

const liveArtworks = [artwork(1, "Live one"), artwork(2, "Live two")];
const fallbackArtworks = [artwork(146148, "Basket of Plums")];
const offline: Failure = { kind: "offline" };
const serverError: Failure = { kind: "server-error", status: 503 };

describe("gallery reducer: initial load", () => {
  test("RF-30: the gallery starts loading, with no search, all categories and no detail", () => {
    expect(initialState).toEqual({ gallery: { status: "loading" }, search: "", category: "All", detail: null });
  });

  test("RF-30: live artworks loaded ⇒ live with those artworks", () => {
    const state = reduce(initialState, { type: "live-loaded", artworks: liveArtworks });
    expect(state.gallery).toEqual({ status: "live", artworks: liveArtworks });
  });

  test("RF-31: live request failed and the fallback loaded ⇒ fallback artworks with the live failure", () => {
    const state = reduce(initialState, { type: "fallback-loaded", artworks: fallbackArtworks, failure: offline });
    expect(state.gallery).toEqual({
      status: "fallback",
      artworks: fallbackArtworks,
      failure: offline,
      retrying: false,
    });
  });

  test("RF-31: live request failed and the fallback did not load ⇒ unavailable, keeping the live failure", () => {
    const state = reduce(initialState, { type: "fallback-unavailable", failure: serverError });
    expect(state.gallery).toEqual({ status: "unavailable", failure: serverError, retrying: false });
  });

  test("RF-30: each outcome keeps search, category and detail, and the previous state is not mutated", () => {
    const before: AppState = { ...initialState, search: "plums", category: "Painting" };
    const snapshot = structuredClone(before);
    for (const state of [
      reduce(before, { type: "live-loaded", artworks: liveArtworks }),
      reduce(before, { type: "fallback-loaded", artworks: fallbackArtworks, failure: offline }),
      reduce(before, { type: "fallback-unavailable", failure: serverError }),
    ]) {
      expect(state).toMatchObject({ search: "plums", category: "Painting", detail: null });
    }
    expect(before).toEqual(snapshot);
  });
});
