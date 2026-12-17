// State → view models (plan D7): "what is shown", as data. Renderers only copy these fields to the DOM.
// Pure: no I/O, no DOM.
import { PLACEHOLDER } from "../config.ts";
import type { AppState } from "../state/gallery-state.ts";
import type { Artwork, ArtworkDetail } from "../types.ts";
import { filterArtworks, getCategories } from "./collection.ts";
import { detailMessage, FALLBACK_UNAVAILABLE_MESSAGE, galleryMessage, showsRetry } from "./messages.ts";

export type CardView = {
  id: number;
  title: string;
  artist: string;
  type: string;
  /** The artwork image, or the placeholder when there is none (RF-26). */
  src: string;
  /** False when `src` is the placeholder, so the renderer does not try to load it with retries. */
  hasImage: boolean;
  /** The same for image and placeholder (RF-28, RF-29). */
  alt: string;
};

export type GalleryView = {
  /** "Loading…" until a list or the "fallback unavailable" message is shown (RF-30). */
  loading: "Loading…" | null;
  /** The artworks that match the search and category (RF-38). */
  cards: CardView[];
  /**
   * "No works found" when the search or category leaves no artwork (RF-90). An empty result, not a
   * failure: it never brings Retry and the status view keeps any failure message.
   */
  empty: "No works found" | null;
};

export type RetryView = { label: "Retry" | "Retrying…"; disabled: boolean };

/** One labelled detail field, as plain text. */
export type DetailField = { label: string; value: string };

/** The open artwork detail. The card data is always shown (RF-67, RF-71); at most one of the rest is set. */
export type DetailView = {
  card: CardView;
  /** "Loading details…" while the detail request is in progress (RF-68). */
  loading: "Loading details…" | null;
  /** The full details once loaded (RF-69): labelled, in the RF-91 order, fields without a value left out (RF-92). */
  details: DetailField[] | null;
  /** The detail message for the failure, shown below the card data (RF-72). */
  message: string | null;
};

export type StatusView = {
  message: string | null;
  /** `null` when the Retry button is hidden. */
  retry: RetryView | null;
};

export function cardView(artwork: Artwork): CardView {
  return {
    id: artwork.id,
    title: artwork.title,
    artist: artwork.artist,
    type: artwork.type,
    src: artwork.imageUrl ?? PLACEHOLDER,
    hasImage: artwork.imageUrl !== undefined,
    alt: artwork.altText,
  };
}

export function galleryView(state: AppState): GalleryView {
  const { gallery } = state;
  switch (gallery.status) {
    case "loading":
      return { loading: "Loading…", cards: [], empty: null };
    case "live":
    case "fallback": {
      const cards = filterArtworks(gallery.artworks, state.search, state.category).map(cardView);
      return { loading: null, cards, empty: cards.length === 0 ? "No works found" : null };
    }
    case "unavailable": // the "fallback unavailable" message is in the status view (RF-58)
      return { loading: null, cards: [], empty: null };
  }
}

/** Visible Retry button: disabled and "Retrying…" while a retry is in progress (RF-48, RF-49). */
const retryButton = (retrying: boolean): RetryView =>
  retrying ? { label: "Retrying…", disabled: true } : { label: "Retry", disabled: false };

export function statusView(state: AppState): StatusView {
  const { gallery } = state;
  switch (gallery.status) {
    case "loading":
    case "live":
      return { message: null, retry: null }; // RF-51: no message once live
    case "fallback": // RF-32; Retry by failure type (RF-43, RF-44, RF-57)
      return {
        message: galleryMessage(gallery.failure),
        retry: showsRetry(gallery.failure) ? retryButton(gallery.retrying) : null,
      };
    case "unavailable": // RF-58; Retry always, whatever the stored failure (RF-59, RF-60, RF-64)
      return { message: FALLBACK_UNAVAILABLE_MESSAGE, retry: retryButton(gallery.retrying) };
  }
}

/** Detail labels and their order (RF-91). */
const DETAIL_FIELDS: readonly (readonly [label: string, key: keyof ArtworkDetail])[] = [
  ["Artist", "artistFull"],
  ["Date", "creationDate"],
  ["Culture", "culture"],
  ["Technique", "technique"],
  ["Dimensions", "dimensions"],
  ["Description", "description"],
];

/** Labelled fields in the RF-91 order; a missing, empty or blank value is left out with its label (RF-92). */
function detailFields(detail: ArtworkDetail): DetailField[] {
  const fields: DetailField[] = [];
  for (const [label, key] of DETAIL_FIELDS) {
    const value = detail[key];
    if (value !== undefined && value.trim() !== "") fields.push({ label, value });
  }
  return fields;
}

/** The loaded details split for the "More info" toggle: Description behind it, the rest at once. */
export type DetailSections = { shown: DetailField[]; more: DetailField | null };

/**
 * Keeps the old modal's "More info" toggle (decision for T40): every field but "Description" is shown
 * at once, in the RF-91 order; "Description", the last field, sits behind the toggle. No Description
 * means no toggle (RF-92).
 */
export function detailSections(fields: readonly DetailField[]): DetailSections {
  return {
    shown: fields.filter((field) => field.label !== "Description"),
    more: fields.find((field) => field.label === "Description") ?? null,
  };
}

/** The category buttons: the categories of the shown list and the selected one (RF-38). */
export type FiltersView = { categories: string[]; selected: string };

/** `null` while no list is shown (loading, unavailable): no buttons, as before the change. */
export function filtersView(state: AppState): FiltersView | null {
  const { gallery } = state;
  if (gallery.status !== "live" && gallery.status !== "fallback") return null;
  return { categories: getCategories(gallery.artworks), selected: state.category };
}

/**
 * Structural equality of two view models (plain data only). main.ts re-renders a part of the page only
 * when its view changes (T41), so images do not reload, buttons keep focus and the modal keeps its toggle.
 */
export function sameView(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every(
    (key) =>
      Object.hasOwn(b, key) &&
      sameView((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

export function detailView(state: AppState): DetailView | null {
  const { detail } = state;
  if (detail === null) return null;
  const card = cardView(detail.artwork);
  if (detail.phase === "loading") {
    return { card, loading: "Loading details…", details: null, message: null }; // RF-68
  }
  if (detail.phase === "loaded") {
    return { card, loading: null, details: detailFields(detail.artwork.detail ?? {}), message: null }; // RF-69
  }
  return { card, loading: null, details: null, message: detailMessage(detail.phase.failed) }; // RF-72
}
