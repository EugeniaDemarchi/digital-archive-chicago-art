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
  };
}
