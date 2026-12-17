// HTTP status → failure type (plan §5). Pure function: no I/O, no DOM.
import type { Failure } from "../types.ts";

/**
 * Decides the outcome of a response from its status alone (RF-9).
 * Returns `null` for 2xx: only then is the body evaluated (RF-10).
 * A status never means "no artworks": only the gallery list parser decides that (RF-19, RF-20).
 */
export function classifyStatus(status: number): Exclude<Failure, { kind: "no-artworks" }> | null {
  if (status >= 200 && status <= 299) return null;
  if (status === 403) return { kind: "access-denied" }; // RF-11
  if (status === 429) return { kind: "too-many-requests" }; // RF-12
  if (status >= 500 && status <= 599) return { kind: "server-error", status }; // RF-13
  return { kind: "unexpected-response", status }; // RF-14
}
