// Failure → gallery / detail message and Retry visibility (spec "Gallery failure messages" and
// "Detail failure messages"). Pure: no I/O, no DOM.
import type { DetailFailure, Failure } from "../types.ts";

const SOURCE = "The Cleveland Museum of Art";
const LOCAL_SELECTION = "Showing a local selection of works."; // RF-34
const DETAIL_NOT_LOADED = "Full details for this work could not be loaded."; // RF-72

/** Shown when the local fallback cannot be loaded, read, or is empty (RF-58). Not a `Failure`: it is a state. */
export const FALLBACK_UNAVAILABLE_MESSAGE = "The artworks are not available right now.";

/** The first sentence of a message: what went wrong. Identical in both spec tables. */
function cause(failure: DetailFailure): string {
  switch (failure.kind) {
    case "offline":
      return "You appear to be offline."; // RF-35: the only one about the connection
    case "unreachable":
      return `${SOURCE} could not be reached.`;
    case "access-denied":
      return `${SOURCE} denied access to its collection (error 403).`;
    case "too-many-requests":
      return `${SOURCE} is receiving too many requests right now (error 429).`;
    case "server-error":
      return `${SOURCE}'s server had an error (error ${failure.status}).`; // RF-36
    case "unexpected-response":
      return `${SOURCE} returned an unexpected response (error ${failure.status}).`; // RF-37
    case "timeout":
      return `${SOURCE} did not respond within 8 seconds.`;
    case "malformed-data":
      return `${SOURCE} returned data that could not be read.`;
    default:
      return assertNever(failure);
  }
}

/** The gallery message for a failure shown together with the fallback artworks (RF-32–RF-37). */
export function galleryMessage(failure: Failure): string {
  const first = failure.kind === "no-artworks" ? `${SOURCE} returned no works.` : cause(failure);
  return `${first} ${LOCAL_SELECTION}`;
}

/** The message shown inside the artwork detail, below the card data (RF-72). */
export function detailMessage(failure: DetailFailure): string {
  return `${cause(failure)} ${DETAIL_NOT_LOADED}`;
}

/** Whether the gallery shows "Retry" next to the message for this failure (RF-43, RF-44). */
export function showsRetry(failure: Failure): boolean {
  switch (failure.kind) {
    case "server-error":
    case "offline":
    case "unreachable":
    case "too-many-requests":
    case "timeout":
      return true; // RF-43
    case "access-denied":
    case "unexpected-response":
    case "no-artworks":
    case "malformed-data":
      return false; // RF-44
    default:
      return assertNever(failure);
  }
}

/** Compile-time exhaustiveness check over `Failure["kind"]` (plan D5). */
function assertNever(value: never): never {
  throw new Error(`Unhandled failure: ${JSON.stringify(value)}`);
}
