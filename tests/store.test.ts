// T25: store over the reducer (plan §2, D6).
import { describe, expect, test, vi } from "vitest";
import { initialState, reduce } from "../src/state/gallery-state.ts";
import type { AppEvent } from "../src/state/gallery-state.ts";
import { createStore } from "../src/state/store.ts";
import type { Artwork } from "../src/types.ts";

const artworks: Artwork[] = [
  { id: 1, title: "Live one", artist: "Anne Vallayer-Coster", type: "Painting", altText: "Live one by Anne Vallayer-Coster" },
];
const loaded: AppEvent = { type: "live-loaded", artworks };

describe("createStore", () => {
  test("starts from the reducer's initial state", () => {
    expect(createStore().getState()).toBe(initialState);
  });

  test("dispatch applies the reducer and getState returns the new state", () => {
    const store = createStore();
    store.dispatch(loaded);
    expect(store.getState()).toEqual(reduce(initialState, loaded));
  });

  test("each subscriber is called once per dispatch, with the new state", () => {
    const store = createStore();
    const first = vi.fn();
    const second = vi.fn();
    store.subscribe(first);
    store.subscribe(second);

    store.dispatch(loaded);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenLastCalledWith(store.getState());

    store.dispatch({ type: "retry-started" });
    store.dispatch({ type: "detail-closed" });
    expect(first).toHaveBeenCalledTimes(3);
    expect(second).toHaveBeenCalledTimes(3);
  });

  test("subscribers see the state already updated when called", () => {
    const store = createStore();
    const seen: string[] = [];
    store.subscribe(() => seen.push(store.getState().gallery.status));
    store.dispatch(loaded);
    expect(seen).toEqual(["live"]);
  });

  test("subscribing alone does not call the subscriber", () => {
    const store = createStore();
    const listener = vi.fn();
    store.subscribe(listener);
    expect(listener).not.toHaveBeenCalled();
  });
});
