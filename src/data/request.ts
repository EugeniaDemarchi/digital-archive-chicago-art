// One request attempt (plan §5, §6.4): offline check, timeout, network rejection, status → outcome,
// 2xx body → JSON. Dependencies are injected so tests pass fakes; no DOM access.
import { classifyStatus } from "../transform/classify.ts";
import type { Failure, Result } from "../types.ts";

export type RequestDeps = {
  /** `window.fetch` in the browser. */
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** `() => navigator.onLine`; only `false` is trusted (D9). */
  isOnline: () => boolean;
  /** Per-attempt limit for the response to arrive: `TIMEOUT_MS` in the browser (RF-15). */
  timeoutMs: number;
};

/**
 * Makes one attempt and returns the outcome without throwing (D5).
 * On 2xx the value is the parsed JSON body, still untrusted (`unknown`); any other status is classified
 * without touching the body (RF-10). An attempt never ends in "no artworks": only the gallery list
 * parser decides that (RF-19, RF-20).
 */
export async function attemptRequest(
  url: string,
  deps: RequestDeps,
): Promise<Result<unknown, Exclude<Failure, { kind: "no-artworks" }>>> {
  if (!deps.isOnline()) return { ok: false, failure: { kind: "offline" } }; // RF-7, RF-8

  // D8: our own timer and flag, so a rejection after our abort is "timeout" whatever its error name.
  // RF-15: the limit covers the whole attempt (headers and body), so the timer lives until it ends.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, deps.timeoutMs);

  try {
    let response: Response;
    try {
      response = await deps.fetch(url, { signal: controller.signal });
    } catch {
      // RF-15: no response within the limit; RF-16: no response, for any other reason.
      return { ok: false, failure: { kind: timedOut ? "timeout" : "unreachable" } };
    }

    const failure = classifyStatus(response.status); // RF-9, RF-11–RF-14
    if (failure !== null) return { ok: false, failure }; // body never read (RF-10)

    let text: string;
    try {
      text = await Promise.race([response.text(), rejectOnAbort(controller.signal)]);
    } catch {
      // RF-15: the body did not finish within the limit; otherwise the connection dropped mid-body (D11, Q3).
      return { ok: false, failure: { kind: timedOut ? "timeout" : "unreachable" } };
    }

    try {
      return { ok: true, value: JSON.parse(text) as unknown };
    } catch {
      return { ok: false, failure: { kind: "malformed-data" } }; // RF-17
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Rejects when the signal aborts. Reading the body stops at our abort even when the body does not
 * observe the signal (plan §6.4); a real `fetch` body also errors on abort, and either way it is "timeout".
 */
function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}
