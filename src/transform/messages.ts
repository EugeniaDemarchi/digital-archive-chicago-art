// Failure → gallery message and Retry visibility (spec "Gallery failure messages"). Pure: no I/O, no DOM.
import type { Failure } from "../types.ts";

const SOURCE = "The Cleveland Museum of Art";
const LOCAL_SELECTION = "Showing a local selection of works."; // RF-34

/** Shown when the local fallback cannot be loaded, read, or is empty (RF-58). Not a `Failure`: it is a state. */
export const FALLBACK_UNAVAILABLE_MESSAGE = "The artworks are not available right now.";

/** The gallery message for a failure shown together with the fallback artworks (RF-32–RF-37). */
export function galleryMessage(failure: Failure): string {
  switch (failure.kind) {
    case "offline":
      return `You appear to be offline. ${LOCAL_SELECTION}`; // RF-35: the only one about the connection
    case "unreachable":
      return `${SOURCE} could not be reached. ${LOCAL_SELECTION}`;
    case "access-denied":
      return `${SOURCE} denied access to its collection (error 403). ${LOCAL_SELECTION}`;
    case "too-many-requests":
      return `${SOURCE} is receiving too many requests right now (error 429). ${LOCAL_SELECTION}`;
    case "server-error":
      return `${SOURCE}'s server had an error (error ${failure.status}). ${LOCAL_SELECTION}`; // RF-36
    case "unexpected-response":
      return `${SOURCE} returned an unexpected response (error ${failure.status}). ${LOCAL_SELECTION}`; // RF-37
    case "timeout":
      return `${SOURCE} did not respond within 8 seconds. ${LOCAL_SELECTION}`;
    case "no-artworks":
      return `${SOURCE} returned no works. ${LOCAL_SELECTION}`;
    case "malformed-data":
      return `${SOURCE} returned data that could not be read. ${LOCAL_SELECTION}`;
    default:
      return assertNever(failure);
  }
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
