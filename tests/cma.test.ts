// T18: gallery request with one automatic retry for server errors (plan §5, D10).
import { afterEach, describe, expect, expectTypeOf, test, vi } from "vitest";
import { GALLERY_URL, detailUrl } from "../src/config.ts";
import { detail, gallery } from "../src/data/cma.ts";
import type { RequestDeps } from "../src/data/request.ts";
import type { ArtworkDetail, DetailFailure } from "../src/types.ts";
import { completeRecord } from "./fixtures/cma-records.ts";

const okBody = JSON.stringify({ info: {}, data: [completeRecord] });

/** Deps whose fetch answers with the given responses in order, one per call. */
function depsAnswering(...answers: Array<() => Promise<Response>>): RequestDeps {
  let call = 0;
  return {
    fetch: vi.fn(async () => {
      const answer = answers[call++];
      if (answer === undefined) throw new Error("unexpected extra request");
      return answer();
    }),
    isOnline: () => true,
    timeoutMs: 8000,
  };
}

const status = (code: number) => async () => new Response(null, { status: code });
const ok = (body = okBody) => async () => new Response(body, { status: 200 });

/** Never answers; rejects when the attempt aborts, like the browser. */
const hangingFetch: RequestDeps["fetch"] = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => {
      reject(new DOMException("The operation was aborted.", "AbortError"));
    });
  });

describe("gallery", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("RF-1: RF-2: RF-3: RF-4: the request goes to the CMA gallery URL", async () => {
    const deps = depsAnswering(ok());
    await gallery(deps);
    expect(vi.mocked(deps.fetch).mock.calls[0]?.[0]).toBe(GALLERY_URL);
  });

  test("RF-18: a 2xx body is parsed into artworks by the list parser", async () => {
    const result = await gallery(depsAnswering(ok()));
    expect(result.ok && result.value.map((artwork) => artwork.id)).toEqual([146148]);
  });

  test("RF-18: a 2xx body without a data array ⇒ malformed data, no retry", async () => {
    const deps = depsAnswering(ok('{"info":{}}'));
    expect(await gallery(deps)).toEqual({ ok: false, failure: { kind: "malformed-data" } });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  test("RF-17: a 2xx with invalid JSON ⇒ malformed data, no retry", async () => {
    const deps = depsAnswering(ok("<html>Maintenance</html>"));
    expect(await gallery(deps)).toEqual({ ok: false, failure: { kind: "malformed-data" } });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  test("RF-39: 5xx then ok ⇒ ok, with exactly 2 requests", async () => {
    const deps = depsAnswering(status(503), ok());
    const result = await gallery(deps);
    expect(result.ok).toBe(true);
    expect(deps.fetch).toHaveBeenCalledTimes(2);
    expect(vi.mocked(deps.fetch).mock.calls[1]?.[0]).toBe(GALLERY_URL);
  });

  test("RF-39: the retry happens only once: 5xx then 5xx ⇒ the second server error, 2 requests", async () => {
    const deps = depsAnswering(status(500), status(502));
    expect(await gallery(deps)).toEqual({
      ok: false,
      failure: { kind: "server-error", status: 502 },
    });
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });

  test("RF-42: 5xx then timeout ⇒ timeout", async () => {
    vi.useFakeTimers();
    let call = 0;
    const deps: RequestDeps = {
      fetch: vi.fn((url: string, init?: RequestInit) =>
        call++ === 0 ? status(500)() : hangingFetch(url, init),
      ),
      isOnline: () => true,
      timeoutMs: 8000,
    };
    const pending = gallery(deps);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await pending).toEqual({ ok: false, failure: { kind: "timeout" } });
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });

  test("RF-42: 5xx then a different failure ⇒ the failure of the automatic retry", async () => {
    expect(await gallery(depsAnswering(status(503), status(429)))).toEqual({
      ok: false,
      failure: { kind: "too-many-requests" },
    });
  });

  test("RF-39: the retry is immediate, with no delay (D10)", async () => {
    vi.useFakeTimers();
    const deps = depsAnswering(status(503), ok());
    const result = await gallery(deps); // resolves without advancing any timer
    expect(result.ok).toBe(true);
  });

  test("RF-45: 429 ⇒ 1 request, no automatic retry", async () => {
    const deps = depsAnswering(status(429), ok());
    expect(await gallery(deps)).toEqual({ ok: false, failure: { kind: "too-many-requests" } });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  test("RF-45: no failure type other than server error is retried", async () => {
    const cases: Array<[string, RequestDeps]> = [
      ["access-denied", depsAnswering(status(403), ok())],
      ["unexpected-response", depsAnswering(status(404), ok())],
      ["unreachable", depsAnswering(async () => Promise.reject(new TypeError("Failed")), ok())],
      ["no-artworks", depsAnswering(ok('{"data":[]}'), ok())],
      ["malformed-data", depsAnswering(ok("not json"), ok())],
    ];
    for (const [kind, deps] of cases) {
      const result = await gallery(deps);
      expect(result.ok, kind).toBe(false);
      expect(!result.ok && result.failure.kind, kind).toBe(kind);
      expect(deps.fetch, kind).toHaveBeenCalledTimes(1);
    }

    const offline: RequestDeps = { ...depsAnswering(ok()), isOnline: () => false };
    expect(await gallery(offline)).toEqual({ ok: false, failure: { kind: "offline" } });
    expect(offline.fetch).not.toHaveBeenCalled();
  });

  test("RF-45: a timeout is not retried", async () => {
    vi.useFakeTimers();
    const deps: RequestDeps = { fetch: vi.fn(hangingFetch), isOnline: () => true, timeoutMs: 8000 };
    const pending = gallery(deps);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await pending).toEqual({ ok: false, failure: { kind: "timeout" } });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });
});

// T19: detail request — one attempt, single-record parser (plan §5).

const detailBody = (data: unknown) => ok(JSON.stringify({ data }));

describe("detail", () => {
  test("RF-70: the request goes to the CMA detail URL of the artwork", async () => {
    const deps = depsAnswering(detailBody(completeRecord));
    await detail(146148, deps);
    expect(vi.mocked(deps.fetch).mock.calls[0]?.[0]).toBe(detailUrl(146148));
  });

  test("RF-70: a 2xx record is read as the artwork's detail fields", async () => {
    expect(await detail(146148, depsAnswering(detailBody(completeRecord)))).toEqual({
      ok: true,
      value: {
        artistFull: "Anne Vallayer-Coster (French, 1744–1818)",
        description: "A still life.",
        technique: "oil on canvas",
        dimensions: "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)",
        creationDate: "1769",
        culture: "France",
      },
    });
  });

  test("RF-41: detail 5xx ⇒ server error with 1 request, no automatic retry", async () => {
    const deps = depsAnswering(status(503), detailBody(completeRecord));
    expect(await detail(146148, deps)).toEqual({
      ok: false,
      failure: { kind: "server-error", status: 503 },
    });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  test("RF-41: no detail failure is retried automatically", async () => {
    for (const code of [403, 404, 429, 500]) {
      const deps = depsAnswering(status(code), detailBody(completeRecord));
      const result = await detail(146148, deps);
      expect(result.ok, String(code)).toBe(false);
      expect(deps.fetch, String(code)).toHaveBeenCalledTimes(1);
    }
  });

  test("RF-70: a 2xx detail body that is not valid JSON ⇒ malformed data", async () => {
    const deps = depsAnswering(ok("<html>Maintenance</html>"));
    expect(await detail(146148, deps)).toEqual({ ok: false, failure: { kind: "malformed-data" } });
  });

  test("RF-70: a 2xx detail body that cannot be read as an artwork ⇒ malformed data", async () => {
    const bodies: unknown[] = [
      {},
      [],
      null,
      "text",
      { data: null },
      { data: [] },
      { data: [completeRecord] },
      { data: "record" },
      { data: { title: "No id" } },
      { data: { id: "146148" } },
    ];
    for (const body of bodies) {
      const deps = depsAnswering(ok(JSON.stringify(body)));
      expect(await detail(146148, deps), JSON.stringify(body)).toEqual({
        ok: false,
        failure: { kind: "malformed-data" },
      });
    }
  });

  test("RF-70: a readable record with no detail fields ⇒ ok with an empty detail", async () => {
    expect(await detail(1, depsAnswering(detailBody({ id: 1 })))).toEqual({ ok: true, value: {} });
  });

  test("RF-72: a detail failure is a DetailFailure, so the compiler rules out \"no artworks\"", () => {
    expectTypeOf(detail).returns.resolves.toEqualTypeOf<
      { ok: true; value: ArtworkDetail } | { ok: false; failure: DetailFailure }
    >();
  });
});
