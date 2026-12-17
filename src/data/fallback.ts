// Local fallback loader (plan §3.4, D12): plain fetch of the same-origin snapshot, validated and normalized
// with the same code as live data. No DOM access.
import { FALLBACK_JSON_PATH } from "../config.ts";
import { normalizeArtwork, normalizeDetail } from "../transform/normalize.ts";
import type { Artwork } from "../types.ts";
import type { RequestDeps } from "./request.ts";

/** Only `fetch`: the fallback has no offline check, timeout or classification (D12). */
export type FallbackDeps = Pick<RequestDeps, "fetch">;

/**
 * Loads `fallback/artworks.json` and returns its artworks, each with its detail filled (RF-31, RF-65).
 * Returns `null` when the file cannot be loaded, cannot be read or contains no artworks: all three are
 * the single "fallback unavailable" state (RF-58, D12), so no failure type is reported.
 */
export async function loadFallback(deps: FallbackDeps): Promise<Artwork[] | null> {
  let body: unknown;
  try {
    const response = await deps.fetch(FALLBACK_JSON_PATH);
    if (!response.ok) return null; // cannot be loaded
    body = await response.json(); // cannot be read: network or JSON error alike (D12)
  } catch {
    return null;
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const records = (body as { artworks?: unknown }).artworks;
  if (!Array.isArray(records)) return null;

  // Same cleaning as the live list (RF-21, RF-22), plus the detail of each record (RF-65).
  const seen = new Set<number>();
  const artworks: Artwork[] = [];
  for (const raw of records as unknown[]) {
    const artwork = normalizeArtwork(raw);
    if (artwork === null || seen.has(artwork.id)) continue;
    seen.add(artwork.id);
    artwork.detail = normalizeDetail(raw);
    artworks.push(artwork);
  }

  return artworks.length === 0 ? null : artworks; // contains no artworks
}
