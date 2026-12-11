// T28: controller, initial load (plan §5, D18). Fake data deps, no network, no DOM.
import { describe, expect, test, vi } from "vitest";
import { createController } from "../src/app/controller.ts";
import type { ControllerDeps } from "../src/app/controller.ts";
import { createStore } from "../src/state/store.ts";
import type { Artwork, Failure, Result } from "../src/types.ts";

const live: Artwork[] = [
  { id: 1, title: "Live one", artist: "Anne Vallayer-Coster", type: "Painting", altText: "Live one by Anne Vallayer-Coster" },
];
const local: Artwork[] = [
  { id: 2, title: "Local one", artist: "Mary Cassatt", type: "Print", altText: "Local one by Mary Cassatt" },
];

const ok = (value: Artwork[]): Result<Artwork[]> => ({ ok: true, value });
const fail = (failure: Failure): Result<Artwork[]> => ({ ok: false, failure });

/** A promise the test settles by hand, to control the order in which the two sources finish. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function setup(galleryResult: Result<Artwork[]>, fallbackResult: Artwork[] | null) {
  const deps = {
    gallery: vi.fn<ControllerDeps["gallery"]>(async () => galleryResult),
    loadFallback: vi.fn<ControllerDeps["loadFallback"]>(async () => fallbackResult),
  };
  const store = createStore();
  return { deps, store, controller: createController(store, deps) };
}

describe("controller start (initial load)", () => {
  test("gallery ok ⇒ live with the live artworks", async () => {
    const { store, controller } = setup(ok(live), local);
    await controller.start();
    expect(store.getState().gallery).toEqual({ status: "live", artworks: live });
  });

  test("RF-31: initial failure ⇒ the fallback artworks, with the failure that selects the message", async () => {
    const failure: Failure = { kind: "offline" };
    const { store, controller } = setup(fail(failure), local);
    await controller.start();
    expect(store.getState().gallery).toEqual({ status: "fallback", artworks: local, failure, retrying: false });
  });

  test("RF-31: every failure type leads to the fallback", async () => {
    const failures: Failure[] = [
      { kind: "offline" },
      { kind: "unreachable" },
      { kind: "access-denied" },
      { kind: "too-many-requests" },
      { kind: "server-error", status: 503 },
      { kind: "unexpected-response", status: 404 },
      { kind: "timeout" },
      { kind: "no-artworks" },
      { kind: "malformed-data" },
    ];
    for (const failure of failures) {
      const { store, controller } = setup(fail(failure), local);
      await controller.start();
      expect(store.getState().gallery).toMatchObject({ status: "fallback", failure });
    }
  });

  test("fallback cannot be loaded ⇒ unavailable, keeping the live failure", async () => {
    const failure: Failure = { kind: "timeout" };
    const { store, controller } = setup(fail(failure), null);
    await controller.start();
    expect(store.getState().gallery).toEqual({ status: "unavailable", failure, retrying: false });
  });

  test("RF-39: the live source is called once, through gallery() (its own 5xx retry is inside it)", async () => {
    const { deps, controller } = setup(fail({ kind: "server-error", status: 500 }), local);
    await controller.start();
    expect(deps.gallery).toHaveBeenCalledTimes(1);
    expect(deps.loadFallback).toHaveBeenCalledTimes(1);
  });

  test("D18: loadFallback() starts before gallery() settles, and its kept result is used", async () => {
    const pending = deferred<Result<Artwork[]>>();
    const deps: ControllerDeps = {
      gallery: vi.fn(() => pending.promise),
      loadFallback: vi.fn(async () => local),
    };
    const store = createStore();
    const started = createController(store, deps).start();

    expect(deps.loadFallback).toHaveBeenCalledTimes(1); // already started, gallery still pending
    expect(store.getState().gallery).toEqual({ status: "loading" }); // RF-30 until a result is shown

    pending.resolve(fail({ kind: "offline" }));
    await started;
    expect(deps.loadFallback).toHaveBeenCalledTimes(1); // the kept result, not a second load
    expect(store.getState().gallery).toMatchObject({ status: "fallback", artworks: local });
  });

  test("a live success does not wait for a slow fallback", async () => {
    const slowFallback = deferred<Artwork[] | null>();
    const deps: ControllerDeps = {
      gallery: vi.fn(async () => ok(live)),
      loadFallback: vi.fn(() => slowFallback.promise),
    };
    const store = createStore();
    await createController(store, deps).start();
    expect(store.getState().gallery).toEqual({ status: "live", artworks: live });
  });

  test("dispatches exactly one result event", async () => {
    const { store, controller } = setup(fail({ kind: "offline" }), local);
    const listener = vi.fn();
    store.subscribe(listener);
    await controller.start();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
