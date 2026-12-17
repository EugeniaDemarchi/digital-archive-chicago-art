// Orchestration (plan §2, §5): decides which event happened and dispatches it. Deps injected, no DOM.
import type { Store } from "../state/store.ts";
import type { Artwork, ArtworkDetail, DetailFailure, Result } from "../types.ts";

/**
 * The data sources, already bound to their own I/O deps (`main.ts` binds the real ones).
 * `gallery` is `data/cma.ts` `gallery()`, which holds the automatic 5xx retry (RF-39);
 * `loadFallback` is `data/fallback.ts` `loadFallback()`, `null` meaning "fallback unavailable".
 * `detail` is `data/cma.ts` `detail()`: one attempt, never retried (RF-41).
 */
export type ControllerDeps = {
  gallery(): Promise<Result<Artwork[]>>;
  loadFallback(): Promise<Artwork[] | null>;
  detail(id: number): Promise<Result<ArtworkDetail, DetailFailure>>;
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
  /**
   * Opens the detail with the card data at once (RF-67). In fallback mode it is filled from the
   * fallback data with no request (RF-65, RF-66); otherwise one request fills it or selects its message.
   */
  openDetail(artwork: Artwork): Promise<void>;
  /** Closes the detail; a response still pending for it becomes stale and is ignored. */
  closeDetail(): void;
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

    async openDetail(artwork) {
      const fallbackMode = store.getState().gallery.status === "fallback";
      store.dispatch({ type: "detail-opened", artwork });
      // The token of this opening: a response that arrives after a close or another opening is stale.
      const request = store.getState().detailRequest;

      if (fallbackMode) {
        // Fallback works always carry their detail (RF-81); `{}` only satisfies the optional type.
        store.dispatch({ type: "detail-loaded", request, detail: artwork.detail ?? {} });
        return;
      }
      const result = await deps.detail(artwork.id);
      store.dispatch(
        result.ok
          ? { type: "detail-loaded", request, detail: result.value } // RF-69
          : { type: "detail-failed", request, failure: result.failure }, // RF-71, RF-72
      );
    },

    closeDetail() {
      store.dispatch({ type: "detail-closed" });
    },
  };
}
