// CMA requests (plan §5): the gallery with one automatic retry for server errors, and the detail of
// one artwork with a single attempt. No DOM access.
import { GALLERY_URL, detailUrl } from "../config.ts";
import { parseGalleryList } from "../transform/collection.ts";
import { normalizeArtwork, normalizeDetail } from "../transform/normalize.ts";
import type { Artwork, ArtworkDetail, DetailFailure, RawDetailResponse, Result } from "../types.ts";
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

/**
 * Requests the detail of one artwork: a single attempt, never retried automatically (RF-41).
 * The body must hold one artwork record, otherwise it is "malformed data" (RF-70).
 * The failure is a `DetailFailure`: "no artworks" cannot occur for a single artwork (RF-72).
 */
export async function detail(
  id: number,
  deps: RequestDeps,
): Promise<Result<ArtworkDetail, DetailFailure>> {
  const response = await attemptRequest(detailUrl(id), deps);
  return response.ok ? parseDetailRecord(response.value) : response;
}

/**
 * Single-record parser for the detail body `{ data: {...} }` (plan §1). The record is an artwork when
 * it passes the same check as a gallery record: an object with a numeric id (RF-21, RF-70).
 */
function parseDetailRecord(body: unknown): Result<ArtworkDetail, DetailFailure> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, failure: { kind: "malformed-data" } };
  }
  const record = (body as RawDetailResponse).data;
  if (normalizeArtwork(record) === null) return { ok: false, failure: { kind: "malformed-data" } };
  return { ok: true, value: normalizeDetail(record) };
}
