// T26–T27: view models for cards, gallery, status bar and detail (plan D7).
import { describe, expect, test } from "vitest";
import { PLACEHOLDER } from "../src/config.ts";
import { initialState, reduce } from "../src/state/gallery-state.ts";
import type { AppState } from "../src/state/gallery-state.ts";
import { detailMessage, FALLBACK_UNAVAILABLE_MESSAGE, galleryMessage } from "../src/transform/messages.ts";
import { cardView, detailSections, detailView, galleryView, statusView } from "../src/transform/view.ts";
import type { DetailField } from "../src/transform/view.ts";
import type { Artwork, ArtworkDetail, DetailFailure, Failure } from "../src/types.ts";

const withImage: Artwork = {
  id: 1,
  title: "Basket of Plums",
  artist: "Anne Vallayer-Coster",
  type: "Painting",
  imageUrl: "https://openaccess-cdn.clevelandart.org/1971.47/1971.47_web.jpg",
  altText: "Basket of Plums by Anne Vallayer-Coster",
};
const withoutImage: Artwork = {
  id: 2,
  title: "Untitled",
  artist: "Unknown artist",
  type: "Drawing",
  altText: "Untitled by Unknown artist",
};

const fallbackWith = (failure: Failure): AppState =>
  reduce(initialState, { type: "fallback-loaded", artworks: [withImage], failure });
const unavailableWith = (failure: Failure): AppState =>
  reduce(initialState, { type: "fallback-unavailable", failure });

const retryShown: Failure[] = [
  { kind: "server-error", status: 503 },
  { kind: "offline" },
  { kind: "unreachable" },
  { kind: "too-many-requests" },
  { kind: "timeout" },
];
const retryHidden: Failure[] = [
  { kind: "access-denied" },
  { kind: "unexpected-response", status: 404 },
  { kind: "no-artworks" },
  { kind: "malformed-data" },
];

describe("cardView", () => {
  test("RF-26: an artwork with an image loads that image", () => {
    expect(cardView(withImage)).toMatchObject({ src: withImage.imageUrl, hasImage: true });
  });

  test("RF-26: an artwork without an image shows the existing placeholder", () => {
    expect(cardView(withoutImage)).toMatchObject({ src: PLACEHOLDER, hasImage: false });
  });

  test("RF-28: the image alt text is \"<title> by <artist>\" with the displayed values", () => {
    expect(cardView(withImage).alt).toBe("Basket of Plums by Anne Vallayer-Coster");
    expect(cardView(withoutImage).alt).toBe("Untitled by Unknown artist");
  });

  test("RF-29: the placeholder has the same alt text as the image would", () => {
    expect(cardView(withoutImage).alt).toBe(withoutImage.altText);
  });

  test("RF-28: the card shows the displayed title, artist and type", () => {
    expect(cardView(withoutImage)).toMatchObject({
      id: 2,
      title: "Untitled",
      artist: "Unknown artist",
      type: "Drawing",
    });
  });
});

describe("galleryView", () => {
  test("RF-30: while loading, the gallery shows \"Loading…\"", () => {
    expect(galleryView(initialState)).toEqual({ loading: "Loading…", cards: [], empty: null });
  });

  test("RF-30: live artworks ⇒ no \"Loading…\", one card per artwork", () => {
    const state = reduce(initialState, { type: "live-loaded", artworks: [withImage, withoutImage] });
    expect(galleryView(state)).toEqual({ loading: null, cards: [cardView(withImage), cardView(withoutImage)], empty: null });
  });

  test("RF-30: fallback artworks ⇒ no \"Loading…\", also while retrying", () => {
    const state = fallbackWith({ kind: "offline" });
    expect(galleryView(state)).toEqual({ loading: null, cards: [cardView(withImage)], empty: null });
    expect(galleryView(reduce(state, { type: "retry-started" })).loading).toBeNull();
  });

  test("RF-30: the \"fallback unavailable\" message is shown ⇒ no \"Loading…\" and no cards", () => {
    const state = unavailableWith({ kind: "timeout" });
    expect(galleryView(state)).toEqual({ loading: null, cards: [], empty: null });
    expect(galleryView(reduce(state, { type: "retry-started" }))).toEqual({ loading: null, cards: [], empty: null });
  });

  test("RF-38: the cards follow the search text and the selected category", () => {
    const live = reduce(initialState, { type: "live-loaded", artworks: [withImage, withoutImage] });
    expect(galleryView({ ...live, search: "plums" }).cards.map((card) => card.id)).toEqual([1]);
    expect(galleryView({ ...live, category: "Drawing" }).cards.map((card) => card.id)).toEqual([2]);
  });

  test("RF-90: a search or category that leaves no artwork ⇒ \"No works found\"", () => {
    const live = reduce(initialState, { type: "live-loaded", artworks: [withImage, withoutImage] });
    expect(galleryView({ ...live, search: "zzz" })).toEqual({ loading: null, cards: [], empty: "No works found" });
    expect(galleryView({ ...live, search: "plums", category: "Drawing" }).empty).toBe("No works found");
  });

  test("RF-90: an empty result over the fallback does not change the failure message or Retry", () => {
    const failure: Failure = { kind: "offline" };
    const state = { ...fallbackWith(failure), search: "zzz" };
    expect(galleryView(state).empty).toBe("No works found");
    expect(statusView(state)).toEqual({
      message: galleryMessage(failure),
      retry: { label: "Retry", disabled: false },
    });
  });

  test("RF-90: \"No works found\" never comes with Retry, live or while loading / unavailable", () => {
    const live = { ...reduce(initialState, { type: "live-loaded", artworks: [withImage] }), search: "zzz" };
    expect(statusView(live)).toEqual({ message: null, retry: null });
    expect(galleryView({ ...initialState, search: "zzz" }).empty).toBeNull();
    expect(galleryView({ ...unavailableWith({ kind: "timeout" }), search: "zzz" }).empty).toBeNull();
  });
});

describe("statusView", () => {
  test("RF-30: while loading, there is no gallery message and no Retry", () => {
    expect(statusView(initialState)).toEqual({ message: null, retry: null });
  });

  test("RF-51: live artworks ⇒ no gallery message and no Retry", () => {
    const state = reduce(initialState, { type: "live-loaded", artworks: [withImage] });
    expect(statusView(state)).toEqual({ message: null, retry: null });
  });

  test("RF-43: fallback with server error, offline, unreachable, too many requests or timeout ⇒ Retry shown", () => {
    for (const failure of retryShown) {
      expect(statusView(fallbackWith(failure)), failure.kind).toEqual({
        message: galleryMessage(failure),
        retry: { label: "Retry", disabled: false },
      });
    }
  });

  test("RF-44: fallback with access denied, unexpected response, no artworks or malformed data ⇒ no Retry", () => {
    for (const failure of retryHidden) {
      expect(statusView(fallbackWith(failure)), failure.kind).toEqual({
        message: galleryMessage(failure),
        retry: null,
      });
    }
  });

  test("RF-48: while a retry is in progress, Retry is disabled", () => {
    const state = reduce(fallbackWith({ kind: "offline" }), { type: "retry-started" });
    expect(statusView(state).retry?.disabled).toBe(true);
  });

  test("RF-49: while a retry is in progress, Retry reads \"Retrying…\" and the message stays", () => {
    const state = reduce(fallbackWith({ kind: "offline" }), { type: "retry-started" });
    expect(statusView(state)).toEqual({
      message: galleryMessage({ kind: "offline" }),
      retry: { label: "Retrying…", disabled: true },
    });
  });

  test("RF-58: unavailable ⇒ the \"fallback unavailable\" message, not the live failure's message", () => {
    expect(statusView(unavailableWith({ kind: "timeout" })).message).toBe(FALLBACK_UNAVAILABLE_MESSAGE);
  });

  test("RF-59: unavailable ⇒ Retry is shown even when the stored failure hides Retry (e.g. access-denied)", () => {
    for (const failure of [...retryHidden, ...retryShown]) {
      expect(statusView(unavailableWith(failure)), failure.kind).toEqual({
        message: FALLBACK_UNAVAILABLE_MESSAGE,
        retry: { label: "Retry", disabled: false },
      });
    }
  });

  test("RF-49: unavailable while retrying ⇒ same message, Retry disabled and \"Retrying…\"", () => {
    const state = reduce(unavailableWith({ kind: "access-denied" }), { type: "retry-started" });
    expect(statusView(state)).toEqual({
      message: FALLBACK_UNAVAILABLE_MESSAGE,
      retry: { label: "Retrying…", disabled: true },
    });
  });
});

describe("detailView", () => {
  const fullDetail: ArtworkDetail = {
    artistFull: "Anne Vallayer-Coster (French, 1744–1818)",
    description: "A still life.",
    technique: "oil on canvas",
    dimensions: "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)",
    creationDate: "1769",
    culture: "France",
  };
  const live = reduce(initialState, { type: "live-loaded", artworks: [withImage] });
  const opened = reduce(live, { type: "detail-opened", artwork: withImage });
  const request = opened.detailRequest;
  const loadedWith = (detail: ArtworkDetail) =>
    detailView(reduce(opened, { type: "detail-loaded", request, detail }));

  /** All six fields, labelled, in the RF-91 order. */
  const allFields = [
    { label: "Artist", value: "Anne Vallayer-Coster (French, 1744–1818)" },
    { label: "Date", value: "1769" },
    { label: "Culture", value: "France" },
    { label: "Technique", value: "oil on canvas" },
    { label: "Dimensions", value: "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)" },
    { label: "Description", value: "A still life." },
  ];

  test("RF-68: no detail open ⇒ no detail view", () => {
    expect(detailView(live)).toBeNull();
  });

  test("RF-68: while the detail request is in progress ⇒ card data and \"Loading details…\"", () => {
    expect(detailView(opened)).toEqual({
      card: cardView(withImage),
      loading: "Loading details…",
      details: null,
      message: null,
    });
  });

  test("RF-69: the request succeeds ⇒ the full details replace \"Loading details…\"", () => {
    expect(loadedWith(fullDetail)).toEqual({
      card: cardView(withImage),
      loading: null,
      details: allFields,
      message: null,
    });
  });

  test("RF-69: loaded with no detail fields ⇒ an empty list, not \"Loading details…\"", () => {
    expect(loadedWith({})).toMatchObject({ loading: null, details: [], message: null });
  });

  test("RF-91: the fields are labelled Artist, Date, Culture, Technique, Dimensions, Description, in that order", () => {
    expect(loadedWith(fullDetail)?.details?.map((field) => field.label)).toEqual([
      "Artist",
      "Date",
      "Culture",
      "Technique",
      "Dimensions",
      "Description",
    ]);
  });

  test("RF-91: the order does not depend on the order of the detail data", () => {
    const reversed: ArtworkDetail = {
      culture: "France",
      creationDate: "1769",
      description: "A still life.",
      dimensions: "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)",
      technique: "oil on canvas",
      artistFull: "Anne Vallayer-Coster (French, 1744–1818)",
    };
    expect(loadedWith(reversed)?.details).toEqual(allFields);
  });

  test("RF-92: a field with no value is not listed, so neither it nor its label is shown", () => {
    expect(loadedWith({ creationDate: "1769", dimensions: "38 x 46.2 cm" })?.details).toEqual([
      { label: "Date", value: "1769" },
      { label: "Dimensions", value: "38 x 46.2 cm" },
    ]);
  });

  test("RF-92: an empty or blank value counts as no value", () => {
    expect(loadedWith({ artistFull: "", culture: "   ", technique: "oil on canvas" })?.details).toEqual([
      { label: "Technique", value: "oil on canvas" },
    ]);
  });

  test("RF-72: the request fails ⇒ the detail message replaces \"Loading details…\", below the card data", () => {
    const failures: DetailFailure[] = [
      { kind: "offline" },
      { kind: "unreachable" },
      { kind: "access-denied" },
      { kind: "too-many-requests" },
      { kind: "server-error", status: 502 },
      { kind: "unexpected-response", status: 404 },
      { kind: "timeout" },
      { kind: "malformed-data" },
    ];
    for (const failure of failures) {
      const failed = reduce(opened, { type: "detail-failed", request, failure });
      expect(detailView(failed), failure.kind).toEqual({
        card: cardView(withImage),
        loading: null,
        details: null,
        message: detailMessage(failure),
      });
    }
  });
});

// T40: the "More info" toggle keeps Description behind it (decision for T40); RF-91 order kept.
describe("detailSections", () => {
  const field = (label: string): DetailField => ({ label, value: `${label} value` });

  test("Description goes behind More info; the other fields are shown at once, in RF-91 order", () => {
    const fields = ["Artist", "Date", "Culture", "Technique", "Dimensions", "Description"].map(field);
    expect(detailSections(fields)).toEqual({
      shown: ["Artist", "Date", "Culture", "Technique", "Dimensions"].map(field),
      more: field("Description"),
    });
  });

  test("RF-92: with no Description there is nothing behind More info", () => {
    const fields = ["Artist", "Dimensions"].map(field);
    expect(detailSections(fields)).toEqual({ shown: fields, more: null });
  });

  test("only Description: nothing shown at once, Description behind More info", () => {
    expect(detailSections([field("Description")])).toEqual({ shown: [], more: field("Description") });
  });
});
