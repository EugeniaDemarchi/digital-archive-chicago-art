// App state and its reducer (plan §3.3, §5, D6). Pure: no I/O, no DOM.
import type { Artwork, DetailState, Failure, GalleryState } from "../types.ts";
import { ALL_CATEGORIES } from "../transform/collection.ts";

/** The gallery state plus the fields that sit "alongside" it (plan §3.3). */
export type AppState = {
  gallery: GalleryState;
  search: string;
  category: string;
  detail: DetailState | null;
};

/**
 * Outcomes of the initial load (plan §5). The controller decides which one happened:
 * live ok ⇒ "live-loaded"; live failed ⇒ "fallback-loaded" or "fallback-unavailable",
 * depending on the fallback result kept in memory (D18).
 */
export type AppEvent =
  | { type: "live-loaded"; artworks: Artwork[] }
  | { type: "fallback-loaded"; artworks: Artwork[]; failure: Failure }
  | { type: "fallback-unavailable"; failure: Failure };

/** "Loading…" until a list or the "fallback unavailable" message is shown (RF-30). */
export const initialState: AppState = {
  gallery: { status: "loading" },
  search: "",
  category: ALL_CATEGORIES,
  detail: null,
};

export function reduce(state: AppState, event: AppEvent): AppState {
  switch (event.type) {
    case "live-loaded":
      return { ...state, gallery: { status: "live", artworks: event.artworks } };
    case "fallback-loaded": // RF-31
      return {
        ...state,
        gallery: { status: "fallback", artworks: event.artworks, failure: event.failure, retrying: false },
      };
    case "fallback-unavailable": // RF-58; the live failure is kept for RF-63
      return { ...state, gallery: { status: "unavailable", failure: event.failure, retrying: false } };
    default: {
      const unhandled: never = event;
      return unhandled;
    }
  }
}
