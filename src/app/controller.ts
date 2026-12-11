// Orchestration (plan §2, §5): decides which event happened and dispatches it. Deps injected, no DOM.
import type { Store } from "../state/store.ts";
import type { Artwork, Result } from "../types.ts";

/**
 * The data sources, already bound to their own I/O deps (`main.ts` binds the real ones).
 * `gallery` is `data/cma.ts` `gallery()`, which holds the automatic 5xx retry (RF-39);
 * `loadFallback` is `data/fallback.ts` `loadFallback()`, `null` meaning "fallback unavailable".
 */
export type ControllerDeps = {
  gallery(): Promise<Result<Artwork[]>>;
  loadFallback(): Promise<Artwork[] | null>;
};

export type Controller = {
  /** Initial load: live ⇒ "live-loaded"; live failed ⇒ the kept fallback (RF-31) or unavailable. */
  start(): Promise<void>;
  /**
   * The visitor's Retry (RF-46): calls the live source through `gallery()` (RF-40). From `unavailable`,
   * a live failure loads the fallback again (RF-61, RF-62). Does nothing unless the gallery is in
   * `fallback` or `unavailable` and no retry is already running (RF-48: the button is disabled then).
   */
  retry(): Promise<void>;
};

export function createController(store: Store, deps: ControllerDeps): Controller {
  return {
    async start() {
      // D18: the fallback starts together with the live request and its result is kept, so a device
      // that went offline still has it.
      const fallback = deps.loadFallback();
      const result = await deps.gallery();
      if (result.ok) {
        store.dispatch({ type: "live-loaded", artworks: result.value });
        return;
      }
      const artworks = await fallback;
      store.dispatch(
        artworks === null
          ? { type: "fallback-unavailable", failure: result.failure }
          : { type: "fallback-loaded", artworks, failure: result.failure },
      );
    },

    async retry() {
      const gallery = store.getState().gallery;
      if ((gallery.status !== "fallback" && gallery.status !== "unavailable") || gallery.retrying) return;
      const from = gallery.status;

      store.dispatch({ type: "retry-started" }); // RF-47–RF-49, RF-60
      const result = await deps.gallery();
      if (result.ok) {
        store.dispatch({ type: "live-loaded", artworks: result.value }); // RF-50–RF-54
        return;
      }
      if (from === "fallback") {
        store.dispatch({ type: "retry-failed", failure: result.failure }); // RF-56, RF-57
        return;
      }
      // From unavailable: a new load, not the kept result, which already failed (RF-62, plan §5).
      const artworks = await deps.loadFallback();
      store.dispatch(
        artworks === null
          ? { type: "fallback-unavailable", failure: result.failure } // RF-64
          : { type: "fallback-loaded", artworks, failure: result.failure }, // RF-63
      );
    },
  };
}
