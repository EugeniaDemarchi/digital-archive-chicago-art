// State → view models (plan D7): "what is shown", as data. Renderers only copy these fields to the DOM.
// Pure: no I/O, no DOM.
import { PLACEHOLDER } from "../config.ts";
import type { AppState } from "../state/gallery-state.ts";
import type { Artwork } from "../types.ts";
import { filterArtworks } from "./collection.ts";
import { FALLBACK_UNAVAILABLE_MESSAGE, galleryMessage, showsRetry } from "./messages.ts";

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
