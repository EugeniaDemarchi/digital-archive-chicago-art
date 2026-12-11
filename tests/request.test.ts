// T16: one request attempt — offline check, status → outcome, network rejection (plan §5, §6.4).
import { afterEach, describe, expect, test, vi } from "vitest";
import { attemptRequest } from "../src/data/request.ts";
import type { RequestDeps } from "../src/data/request.ts";

const URL = "https://example.test/api/artworks/";

/** Deps with a fake fetch; online unless told otherwise. */
function makeDeps(fetchImpl: RequestDeps["fetch"], online = true): RequestDeps {
  return { fetch: vi.fn(fetchImpl), isOnline: () => online, timeoutMs: 8000 };
}

/** A response whose body errors if anything tries to read it. `pulled` records any read attempt. */
function unreadableResponse(status: number): { response: Response; pulled: () => boolean } {
  let wasPulled = false;
  // highWaterMark 0: the stream pulls only when something reads it, never on its own to fill a buffer.
  const body = new ReadableStream<Uint8Array>(
    {
      pull() {
        wasPulled = true;
        throw new Error("body is unreadable");
      },
    },
    { highWaterMark: 0 },
  );
  return { response: new Response(body, { status }), pulled: () => wasPulled };
}

describe("attemptRequest", () => {
  test("RF-7: the device reports no connection ⇒ offline", async () => {
    const deps = makeDeps(async () => new Response("{}"), false);
    expect(await attemptRequest(URL, deps)).toEqual({ ok: false, failure: { kind: "offline" } });
  });

  test("RF-8: the device reports no connection ⇒ fetch is never called", async () => {
    const deps = makeDeps(async () => new Response("{}"), false);
    await attemptRequest(URL, deps);
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  test("RF-8: online is checked before each attempt", async () => {
    let online = true;
    const deps: RequestDeps = {
      fetch: vi.fn(async () => new Response("{}")),
      isOnline: () => online,
      timeoutMs: 8000,
    };
    expect((await attemptRequest(URL, deps)).ok).toBe(true);
    online = false;
    expect(await attemptRequest(URL, deps)).toEqual({ ok: false, failure: { kind: "offline" } });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  test("RF-16: fetch rejects (no HTTP response) ⇒ unreachable", async () => {
    const deps = makeDeps(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await attemptRequest(URL, deps)).toEqual({
      ok: false,
      failure: { kind: "unreachable" },
    });
  });

  test("RF-9: the request goes to the given URL and the status decides the outcome", async () => {
    const deps = makeDeps(async () => new Response("{}", { status: 200 }));
    const result = await attemptRequest(URL, deps);
    expect(vi.mocked(deps.fetch).mock.calls[0]?.[0]).toBe(URL);
    expect(result.ok).toBe(true);
  });

  test("RF-10: a 403 with an unreadable body ⇒ access denied, and the body is never read", async () => {
    const { response, pulled } = unreadableResponse(403);
    const deps = makeDeps(async () => response);
    expect(await attemptRequest(URL, deps)).toEqual({
      ok: false,
      failure: { kind: "access-denied" },
    });
    expect(response.bodyUsed).toBe(false);
    expect(pulled()).toBe(false);
  });

  test("RF-10: no non-2xx body is ever read", async () => {
    for (const status of [404, 429, 500, 503]) {
      const { response, pulled } = unreadableResponse(status);
      await attemptRequest(URL, makeDeps(async () => response));
      expect(response.bodyUsed, String(status)).toBe(false);
      expect(pulled(), String(status)).toBe(false);
    }
  });

  test("RF-11: 403 ⇒ access denied", async () => {
    const deps = makeDeps(async () => new Response(null, { status: 403 }));
    expect(await attemptRequest(URL, deps)).toEqual({
      ok: false,
      failure: { kind: "access-denied" },
    });
  });

  test("RF-12: 429 ⇒ too many requests", async () => {
    const deps = makeDeps(async () => new Response(null, { status: 429 }));
    expect(await attemptRequest(URL, deps)).toEqual({
      ok: false,
      failure: { kind: "too-many-requests" },
    });
  });

  test("RF-13: 503 ⇒ server error with the status", async () => {
    const deps = makeDeps(async () => new Response(null, { status: 503 }));
    expect(await attemptRequest(URL, deps)).toEqual({
      ok: false,
      failure: { kind: "server-error", status: 503 },
    });
  });

  test("RF-14: 404 ⇒ unexpected response with the status", async () => {
    const deps = makeDeps(async () => new Response(null, { status: 404 }));
    expect(await attemptRequest(URL, deps)).toEqual({
      ok: false,
      failure: { kind: "unexpected-response", status: 404 },
    });
  });
});

// T17: timeout and body reading (plan D8, D11, §6.4).

/** A fetch that never answers and rejects with an AbortError when its signal aborts, like the browser. */
const hangingFetch: RequestDeps["fetch"] = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => {
      reject(new DOMException("The operation was aborted.", "AbortError"));
    });
  });

describe("attemptRequest: timeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("RF-15: still waiting at 7 999 ms, timeout at 8 000 ms", async () => {
    vi.useFakeTimers();
    let settled: Awaited<ReturnType<typeof attemptRequest>> | undefined;
    const pending = attemptRequest(URL, makeDeps(hangingFetch)).then((result) => {
      settled = result;
    });

    await vi.advanceTimersByTimeAsync(7999);
    expect(settled).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toEqual({ ok: false, failure: { kind: "timeout" } });
  });

  test("RF-15: the attempt uses the injected timeout, not a fixed value", async () => {
    vi.useFakeTimers();
    const deps: RequestDeps = { ...makeDeps(hangingFetch), timeoutMs: 100 };
    const pending = attemptRequest(URL, deps);
    await vi.advanceTimersByTimeAsync(100);
    expect(await pending).toEqual({ ok: false, failure: { kind: "timeout" } });
  });

  test("RF-15: the timer is cleared when the attempt ends", async () => {
    vi.useFakeTimers();
    await attemptRequest(URL, makeDeps(async () => new Response("{}")));
    expect(vi.getTimerCount()).toBe(0);
  });

  test("RF-15: a 2xx whose body stalls past 8 s ⇒ timeout (the limit covers the whole attempt)", async () => {
    vi.useFakeTimers();
    // Headers arrive at once; part of the body arrives, then nothing more. The body ignores the signal.
    const stalledBody = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"data":['));
        },
        pull: () => new Promise<void>(() => {}),
      },
      { highWaterMark: 0 },
    );
    let settled: Awaited<ReturnType<typeof attemptRequest>> | undefined;
    const pending = attemptRequest(
      URL,
      makeDeps(async () => new Response(stalledBody, { status: 200 })),
    ).then((result) => {
      settled = result;
    });

    await vi.advanceTimersByTimeAsync(7999);
    expect(settled).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toEqual({ ok: false, failure: { kind: "timeout" } });
  });

  test("RF-16: a rejection before the timeout is unreachable, even if it is an AbortError", async () => {
    const deps = makeDeps(async () => {
      throw new DOMException("Aborted by something else", "AbortError");
    });
    expect(await attemptRequest(URL, deps)).toEqual({
      ok: false,
      failure: { kind: "unreachable" },
    });
  });
});

describe("attemptRequest: 2xx body", () => {
  test("RF-10: a 2xx body is parsed as JSON and returned", async () => {
    const deps = makeDeps(async () => new Response('{"data":[{"id":1}]}', { status: 200 }));
    expect(await attemptRequest(URL, deps)).toEqual({
      ok: true,
      value: { data: [{ id: 1 }] },
    });
  });

  test("RF-16: a 2xx whose body cannot be read (connection dropped) ⇒ unreachable", async () => {
    const { response } = unreadableResponse(200);
    expect(await attemptRequest(URL, makeDeps(async () => response))).toEqual({
      ok: false,
      failure: { kind: "unreachable" },
    });
  });

  test("RF-17: a 2xx whose body is not valid JSON ⇒ malformed data", async () => {
    for (const body of ["<html>Maintenance</html>", "", '{"data": [', "undefined"]) {
      const deps = makeDeps(async () => new Response(body, { status: 200 }));
      expect(await attemptRequest(URL, deps), JSON.stringify(body)).toEqual({
        ok: false,
        failure: { kind: "malformed-data" },
      });
    }
  });
});
