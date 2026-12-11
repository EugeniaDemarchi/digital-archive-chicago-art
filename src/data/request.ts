// One request attempt (plan §5, §6.4): offline check, network rejection, status → outcome.
// Dependencies are injected so tests pass fakes; no DOM access.
import { classifyStatus } from "../transform/classify.ts";
import type { Result } from "../types.ts";

export type RequestDeps = {
  /** `window.fetch` in the browser. */
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** `() => navigator.onLine`; only `false` is trusted (D9). */
  isOnline: () => boolean;
  /** Per-attempt limit, `TIMEOUT_MS` in the browser (used from T17, RF-15). */
  timeoutMs: number;
};

/**
 * Makes one attempt and returns the outcome without throwing (D5).
 * A 2xx response is returned unread; any other status is classified without touching the body (RF-10).
 */
export async function attemptRequest(url: string, deps: RequestDeps): Promise<Result<Response>> {
  if (!deps.isOnline()) return { ok: false, failure: { kind: "offline" } }; // RF-7, RF-8

  let response: Response;
  try {
    response = await deps.fetch(url);
  } catch {
    return { ok: false, failure: { kind: "unreachable" } }; // RF-16: no HTTP response
  }

  const failure = classifyStatus(response.status); // RF-9, RF-11–RF-14
  if (failure !== null) return { ok: false, failure };
  return { ok: true, value: response };
}
