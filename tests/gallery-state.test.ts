// T21–T22: gallery reducer, initial load and Retry from the fallback state (plan §3.3, §5, D6).
import { describe, expect, test } from "vitest";
import { initialState, reduce } from "../src/state/gallery-state.ts";
import { showsRetry } from "../src/transform/messages.ts";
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

describe("gallery reducer: Retry from the fallback state", () => {
  const painting = (id: number, title: string): Artwork => ({ ...artwork(id, title), type: "Painting" });
  const drawing = (id: number, title: string): Artwork => ({ ...artwork(id, title), type: "Drawing" });

  /** Fallback shown after an offline failure, with a search and a category chosen by the visitor. */
  const inFallback: AppState = {
    ...initialState,
    gallery: { status: "fallback", artworks: fallbackArtworks, failure: offline, retrying: false },
    search: "plums",
    category: "Painting",
  };
  const retrying = reduce(inFallback, { type: "retry-started" });

  test("RF-47: while retrying, the fallback artworks stay visible", () => {
    expect(retrying.gallery).toMatchObject({ status: "fallback", artworks: fallbackArtworks });
  });

  test("RF-48: while retrying, the state is marked as retrying (Retry disabled)", () => {
    expect(retrying.gallery).toMatchObject({ retrying: true });
  });

  test("RF-49: while retrying, the failure is kept so its message stays until the outcome", () => {
    expect(retrying.gallery).toMatchObject({ failure: offline });
    expect(retrying).toMatchObject({ search: "plums", category: "Painting" });
  });

  test("RF-50: success ⇒ the live artworks replace the fallback artworks", () => {
    const live = [painting(10, "Live painting")];
    const state = reduce(retrying, { type: "live-loaded", artworks: live });
    expect(state.gallery).toEqual({ status: "live", artworks: live });
  });

  test("RF-51: success ⇒ no failure is left, so no gallery message and no Retry", () => {
    const state = reduce(retrying, { type: "live-loaded", artworks: [painting(10, "Live painting")] });
    expect(state.gallery).not.toHaveProperty("failure");
    expect(state.gallery).not.toHaveProperty("retrying");
  });

  test("RF-52: success ⇒ the search text is kept", () => {
    const state = reduce(retrying, { type: "live-loaded", artworks: [drawing(11, "Live drawing")] });
    expect(state.search).toBe("plums");
  });

  test("RF-53: success ⇒ the selected category is kept when the live artworks have it", () => {
    const state = reduce(retrying, {
      type: "live-loaded",
      artworks: [drawing(11, "Live drawing"), painting(10, "Live painting")],
    });
    expect(state.category).toBe("Painting");
  });

  test("RF-54: success ⇒ \"All\" is selected when the live artworks lack the category", () => {
    const state = reduce(retrying, { type: "live-loaded", artworks: [drawing(11, "Live drawing")] });
    expect(state.category).toBe("All");
  });

  test("RF-56: failure ⇒ the fallback stays with the new failure, no longer retrying", () => {
    const state = reduce(retrying, { type: "retry-failed", failure: serverError });
    expect(state.gallery).toEqual({
      status: "fallback",
      artworks: fallbackArtworks,
      failure: serverError,
      retrying: false,
    });
    expect(state).toMatchObject({ search: "plums", category: "Painting" });
  });

  test("RF-57: failure ⇒ Retry visibility follows the new failure type", () => {
    const cases: [Failure, boolean][] = [
      [{ kind: "timeout" }, true],
      [{ kind: "too-many-requests" }, true],
      [{ kind: "access-denied" }, false],
      [{ kind: "malformed-data" }, false],
    ];
    for (const [failure, retryVisible] of cases) {
      const state = reduce(retrying, { type: "retry-failed", failure });
      expect(state.gallery.status, failure.kind).toBe("fallback");
      const shown = state.gallery.status === "fallback" ? state.gallery.failure : null;
      expect(shown, failure.kind).toEqual(failure);
      expect(shown !== null && showsRetry(shown), failure.kind).toBe(retryVisible);
    }
  });
});

describe("gallery reducer: Retry from the unavailable state", () => {
  const accessDenied: Failure = { kind: "access-denied" };
  const timeout: Failure = { kind: "timeout" };

  /** Live request failed with a failure that has no Retry of its own, and the fallback did not load. */
  const unavailable = reduce(initialState, { type: "fallback-unavailable", failure: accessDenied });
  const retrying = reduce(unavailable, { type: "retry-started" });

  test("RF-59: unavailable is reached for any live failure and is not retrying yet", () => {
    expect(unavailable.gallery).toEqual({ status: "unavailable", failure: accessDenied, retrying: false });
  });

  test("RF-60: while retrying, the state stays unavailable (message kept) and is marked as retrying", () => {
    expect(retrying.gallery).toEqual({ status: "unavailable", failure: accessDenied, retrying: true });
  });

  test("RF-63: the fallback loads after the live source fails again ⇒ fallback with the new live failure", () => {
    const state = reduce(retrying, { type: "fallback-loaded", artworks: fallbackArtworks, failure: timeout });
    expect(state.gallery).toEqual({
      status: "fallback",
      artworks: fallbackArtworks,
      failure: timeout,
      retrying: false,
    });
  });

  test("RF-64: the fallback fails again ⇒ unavailable, no longer retrying, so Retry is offered again", () => {
    const state = reduce(retrying, { type: "fallback-unavailable", failure: timeout });
    expect(state.gallery).toEqual({ status: "unavailable", failure: timeout, retrying: false });
  });

  test("RF-60: a live failure alone does not leave the unavailable state (the fallback is tried next)", () => {
    expect(reduce(retrying, { type: "retry-failed", failure: timeout })).toEqual(retrying);
  });
});
