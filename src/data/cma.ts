// CMA requests (plan §5): the gallery with one automatic retry for server errors. No DOM access.
import { GALLERY_URL } from "../config.ts";
import { parseGalleryList } from "../transform/collection.ts";
import type { Artwork, Result } from "../types.ts";
import { attemptRequest } from "./request.ts";
import type { RequestDeps } from "./request.ts";

/**
 * Requests the gallery list (RF-1–RF-4) and parses it (RF-17, RF-18).
 * A "server error" is retried once, immediately (RF-39, D10); the retry's outcome is the result (RF-42).
 * No other failure type is retried (RF-45). Every gallery request, Retry included, goes through here (RF-40).
 */
export async function gallery(deps: RequestDeps): Promise<Result<Artwork[]>> {
  let result = await galleryAttempt(deps);
  if (!result.ok && result.failure.kind === "server-error") result = await galleryAttempt(deps);
  return result;
}

async function galleryAttempt(deps: RequestDeps): Promise<Result<Artwork[]>> {
  const response = await attemptRequest(GALLERY_URL, deps);
  return response.ok ? parseGalleryList(response.value) : response;
}
