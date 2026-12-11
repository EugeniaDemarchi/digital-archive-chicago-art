// Tiny store over the reducer (plan §2, D6): renderers subscribe and read state. No DOM access.
import { initialState, reduce } from "./gallery-state.ts";
import type { AppEvent, AppState } from "./gallery-state.ts";

export type Listener = (state: AppState) => void;

export type Store = {
  getState(): AppState;
  /** Applies the reducer, then calls every subscriber once with the new state. */
  dispatch(event: AppEvent): void;
  subscribe(listener: Listener): void;
};

export function createStore(): Store {
  let state = initialState;
  const listeners: Listener[] = [];
  return {
    getState: () => state,
    dispatch(event) {
      state = reduce(state, event);
      for (const listener of listeners) listener(state);
    },
    subscribe(listener) {
      listeners.push(listener);
    },
  };
}
