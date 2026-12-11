// App state and its reducer (plan §3.3, §5, D6). Pure: no I/O, no DOM.
import type { Artwork, DetailState, Failure, GalleryState } from "../types.ts";
import { ALL_CATEGORIES, keepOrResetCategory } from "../transform/collection.ts";

/** The gallery state plus the fields that sit "alongside" it (plan §3.3). */
export type AppState = {
  gallery: GalleryState;
  search: string;
  category: string;
  detail: DetailState | null;
};

/**
 * Events (plan §5). The controller decides which one happened.
 * Initial load: live ok ⇒ "live-loaded"; live failed ⇒ "fallback-loaded" or "fallback-unavailable",
 * depending on the fallback result kept in memory (D18).
 * Retry from the fallback state: "retry-started", then "live-loaded" or "retry-failed".
 * Retry from the unavailable state: "retry-started", then "live-loaded"; if the live source fails, the
 * fallback is loaded again (RF-62) ⇒ "fallback-loaded" (RF-63) or "fallback-unavailable" (RF-64).
 */
export type AppEvent =
  | { type: "live-loaded"; artworks: Artwork[] }
  | { type: "fallback-loaded"; artworks: Artwork[]; failure: Failure }
  | { type: "fallback-unavailable"; failure: Failure }
  | { type: "retry-started" }
  | { type: "retry-failed"; failure: Failure };

/** "Loading…" until a list or the "fallback unavailable" message is shown (RF-30). */
export const initialState: AppState = {
  gallery: { status: "loading" },
  search: "",
  category: ALL_CATEGORIES,
  detail: null,
};

export function reduce(state: AppState, event: AppEvent): AppState {
  switch (event.type) {
    case "live-loaded": // RF-50, RF-51; search kept (RF-52), category kept or "All" (RF-53, RF-54)
      return {
        ...state,
        gallery: { status: "live", artworks: event.artworks },
        category: keepOrResetCategory(state.category, event.artworks),
      };
    case "fallback-loaded": // RF-31
      return {
        ...state,
        gallery: { status: "fallback", artworks: event.artworks, failure: event.failure, retrying: false },
      };
    case "fallback-unavailable": // RF-58; the live failure is kept for RF-63
      return { ...state, gallery: { status: "unavailable", failure: event.failure, retrying: false } };
    case "retry-started":
      // From fallback: artworks and message stay (RF-47), retrying (RF-48, RF-49).
      // From unavailable: the "fallback unavailable" message stays (RF-60).
      if (state.gallery.status !== "fallback" && state.gallery.status !== "unavailable") return state;
      return { ...state, gallery: { ...state.gallery, retrying: true } };
    case "retry-failed": // RF-56, RF-57: the new failure decides the message and Retry visibility
      if (state.gallery.status !== "fallback") return state;
      return { ...state, gallery: { ...state.gallery, failure: event.failure, retrying: false } };
    default: {
      const unhandled: never = event;
      return unhandled;
    }
  }
}
