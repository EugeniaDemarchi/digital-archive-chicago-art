// T28: controller, initial load (plan §5, D18). Fake data deps, no network, no DOM.
import { describe, expect, test, vi } from "vitest";
import { createController } from "../src/app/controller.ts";
import type { ControllerDeps } from "../src/app/controller.ts";
import { createStore } from "../src/state/store.ts";
import type { Artwork, ArtworkDetail, DetailFailure, Failure, Result } from "../src/types.ts";

/** Detail dep for tests that never open a detail: fails loudly if called. */
const noDetail: ControllerDeps["detail"] = async () => {
  throw new Error("detail() must not be called in this test");
};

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
    detail: noDetail,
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
      detail: noDetail,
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
      detail: noDetail,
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

// T29: Retry flows (plan §5). The fakes answer in sequence: first the initial load, then the Retry.
function sequenced(galleryResults: Result<Artwork[]>[], fallbackResults: (Artwork[] | null)[]) {
  const deps = {
    gallery: vi.fn<ControllerDeps["gallery"]>(),
    loadFallback: vi.fn<ControllerDeps["loadFallback"]>(),
    detail: noDetail,
  };
  for (const r of galleryResults) deps.gallery.mockResolvedValueOnce(r);
  for (const r of fallbackResults) deps.loadFallback.mockResolvedValueOnce(r);
  const store = createStore();
  return { deps, store, controller: createController(store, deps) };
}

describe("controller retry from the fallback state", () => {
  test("RF-46, RF-40: Retry calls the live source again, through gallery(), and does not reload the fallback", async () => {
    const { deps, controller } = sequenced([fail({ kind: "offline" }), ok(live)], [local]);
    await controller.start();
    await controller.retry();
    expect(deps.gallery).toHaveBeenCalledTimes(2);
    expect(deps.loadFallback).toHaveBeenCalledTimes(1);
  });

  test("while the retry is pending, the fallback stays and retrying is on", async () => {
    const pending = deferred<Result<Artwork[]>>();
    const { deps, store, controller } = sequenced([fail({ kind: "offline" })], [local]);
    await controller.start();
    deps.gallery.mockReturnValueOnce(pending.promise);

    const retried = controller.retry();
    expect(store.getState().gallery).toMatchObject({ status: "fallback", artworks: local, retrying: true });

    pending.resolve(ok(live));
    await retried;
    expect(store.getState().gallery).toEqual({ status: "live", artworks: live });
  });

  test("Retry fails ⇒ the new failure replaces the old one", async () => {
    const failure: Failure = { kind: "access-denied" };
    const { store, controller } = sequenced([fail({ kind: "offline" }), fail(failure)], [local]);
    await controller.start();
    await controller.retry();
    expect(store.getState().gallery).toEqual({ status: "fallback", artworks: local, failure, retrying: false });
  });
});

describe("controller retry from the unavailable state", () => {
  test("RF-61: the live source is called first; success ⇒ live, no fallback load", async () => {
    const { deps, store, controller } = sequenced([fail({ kind: "timeout" }), ok(live)], [null]);
    await controller.start();
    await controller.retry();
    expect(deps.gallery).toHaveBeenCalledTimes(2);
    expect(deps.loadFallback).toHaveBeenCalledTimes(1); // only the initial one
    expect(store.getState().gallery).toEqual({ status: "live", artworks: live });
  });

  test("RF-62: live fails ⇒ the fallback is loaded again, after the live source", async () => {
    const order: string[] = [];
    const { deps, store, controller } = sequenced([fail({ kind: "timeout" })], [null]);
    await controller.start();
    const failure: Failure = { kind: "server-error", status: 502 };
    deps.gallery.mockImplementationOnce(async () => (order.push("gallery"), fail(failure)));
    deps.loadFallback.mockImplementationOnce(async () => (order.push("fallback"), local));

    await controller.retry();
    expect(order).toEqual(["gallery", "fallback"]);
    expect(store.getState().gallery).toEqual({ status: "fallback", artworks: local, failure, retrying: false });
  });

  test("RF-64: live and fallback fail again ⇒ still unavailable", async () => {
    const failure: Failure = { kind: "unreachable" };
    const { deps, store, controller } = sequenced([fail({ kind: "timeout" }), fail(failure)], [null, null]);
    await controller.start();
    await controller.retry();
    expect(deps.loadFallback).toHaveBeenCalledTimes(2);
    expect(store.getState().gallery).toEqual({ status: "unavailable", failure, retrying: false });
  });

  test("while the retry is pending, the unavailable state stays with retrying on (RF-60)", async () => {
    const pending = deferred<Result<Artwork[]>>();
    const { deps, store, controller } = sequenced([fail({ kind: "timeout" })], [null]);
    await controller.start();
    deps.gallery.mockReturnValueOnce(pending.promise);
    deps.loadFallback.mockResolvedValueOnce(null);

    const retried = controller.retry();
    expect(store.getState().gallery).toMatchObject({ status: "unavailable", retrying: true });
    pending.resolve(fail({ kind: "timeout" }));
    await retried;
  });
});

describe("controller retry guard", () => {
  test("Retry does nothing while a retry is already in progress (RF-48)", async () => {
    const pending = deferred<Result<Artwork[]>>();
    const { deps, controller } = sequenced([fail({ kind: "offline" })], [local]);
    await controller.start();
    deps.gallery.mockReturnValueOnce(pending.promise);

    const first = controller.retry();
    await controller.retry();
    expect(deps.gallery).toHaveBeenCalledTimes(2); // initial + first retry only
    pending.resolve(ok(live));
    await first;
  });

  test("Retry does nothing in the live state", async () => {
    const { deps, controller } = sequenced([ok(live)], [local]);
    await controller.start();
    await controller.retry();
    expect(deps.gallery).toHaveBeenCalledTimes(1);
  });
});

// T30: detail flow. `detail` is a fake for `cma.ts` `detail()`, already bound to its request deps.
const localDetail: ArtworkDetail = { artistFull: "Mary Cassatt (American, 1844–1926)", technique: "drypoint" };
const liveDetail: ArtworkDetail = { artistFull: "Anne Vallayer-Coster (French, 1744–1818)", technique: "oil on canvas" };
const localWithDetail: Artwork[] = [{ ...local[0]!, detail: localDetail }];

async function startedIn(mode: "live" | "fallback", detail: ControllerDeps["detail"]) {
  const deps = {
    gallery: vi.fn<ControllerDeps["gallery"]>(async () => (mode === "live" ? ok(live) : fail({ kind: "offline" }))),
    loadFallback: vi.fn<ControllerDeps["loadFallback"]>(async () => localWithDetail),
    detail: vi.fn(detail),
  };
  const store = createStore();
  const controller = createController(store, deps);
  await controller.start();
  return { deps, store, controller };
}

describe("controller detail in fallback mode", () => {
  test("RF-65, RF-66: no request; the detail is filled from the fallback data", async () => {
    const { deps, store, controller } = await startedIn("fallback", noDetail);
    const artwork = localWithDetail[0]!;
    await controller.openDetail(artwork);
    expect(deps.detail).not.toHaveBeenCalled();
    expect(store.getState().detail).toEqual({ artwork: { ...artwork, detail: localDetail }, phase: "loaded" });
  });

  test("RF-66: still no request while a Retry from the fallback is running", async () => {
    const pending = deferred<Result<Artwork[]>>();
    const { deps, controller } = await startedIn("fallback", noDetail);
    deps.gallery.mockReturnValueOnce(pending.promise);
    const retried = controller.retry();

    await controller.openDetail(localWithDetail[0]!);
    expect(deps.detail).not.toHaveBeenCalled();
    pending.resolve(fail({ kind: "offline" }));
    await retried;
  });
});

describe("controller detail in live mode", () => {
  test("RF-67: opens at once with the card data, then makes exactly one request", async () => {
    const pending = deferred<Result<ArtworkDetail, DetailFailure>>();
    const { deps, store, controller } = await startedIn("live", () => pending.promise);
    const artwork = live[0]!;

    const opened = controller.openDetail(artwork);
    expect(store.getState().detail).toEqual({ artwork, phase: "loading" }); // RF-67, RF-68
    expect(deps.detail).toHaveBeenCalledTimes(1);
    expect(deps.detail).toHaveBeenCalledWith(artwork.id);

    pending.resolve({ ok: true, value: liveDetail });
    await opened;
    expect(store.getState().detail).toEqual({ artwork: { ...artwork, detail: liveDetail }, phase: "loaded" }); // RF-69
    expect(deps.detail).toHaveBeenCalledTimes(1);
  });

  test("a failed request is not retried and keeps the card data (RF-41, RF-71)", async () => {
    const failure: DetailFailure = { kind: "server-error", status: 503 };
    const { deps, store, controller } = await startedIn("live", async () => ({ ok: false, failure }));
    const artwork = live[0]!;
    await controller.openDetail(artwork);
    expect(deps.detail).toHaveBeenCalledTimes(1);
    expect(store.getState().detail).toEqual({ artwork, phase: { failed: failure } });
  });

  test("closeDetail closes the open detail, and a response that arrives later is ignored", async () => {
    const pending = deferred<Result<ArtworkDetail, DetailFailure>>();
    const { store, controller } = await startedIn("live", () => pending.promise);

    const opened = controller.openDetail(live[0]!);
    controller.closeDetail();
    expect(store.getState().detail).toBeNull();

    pending.resolve({ ok: true, value: liveDetail });
    await opened;
    expect(store.getState().detail).toBeNull();
  });

  test("a late response for an earlier opening is ignored (request token)", async () => {
    const first = deferred<Result<ArtworkDetail, DetailFailure>>();
    const second = deferred<Result<ArtworkDetail, DetailFailure>>();
    const { deps, store, controller } = await startedIn("live", noDetail);
    deps.detail.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const artwork = live[0]!;

    const openedFirst = controller.openDetail(artwork);
    controller.closeDetail();
    const openedSecond = controller.openDetail(artwork);

    first.resolve({ ok: true, value: { technique: "stale" } });
    await openedFirst;
    expect(store.getState().detail).toEqual({ artwork, phase: "loading" });

    second.resolve({ ok: true, value: liveDetail });
    await openedSecond;
    expect(store.getState().detail).toEqual({ artwork: { ...artwork, detail: liveDetail }, phase: "loaded" });
  });
});
