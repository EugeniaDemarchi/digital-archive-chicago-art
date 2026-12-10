// Gallery list validation and cleaning (plan §5). Pure functions: no I/O, no DOM.
import type { Artwork, RawListResponse, Result } from "../types.ts";
import { normalizeArtwork } from "./normalize.ts";

/**
 * Turns an already parsed gallery body (`{ info, data: [...] }`) into the artworks to display.
 * - no `data` array ⇒ malformed-data (RF-18)
 * - empty list ⇒ no-artworks (RF-19)
 * - records without a numeric id are discarded (RF-21); none left ⇒ no-artworks (RF-20)
 * - duplicate ids keep the first occurrence (RF-22)
 * - every remaining record is normalized and returned in order, however many there are (RF-6)
 */
export function parseGalleryList(body: unknown): Result<Artwork[]> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, failure: { kind: "malformed-data" } };
  }
  const data = (body as RawListResponse).data;
  if (!Array.isArray(data)) return { ok: false, failure: { kind: "malformed-data" } };
  if (data.length === 0) return { ok: false, failure: { kind: "no-artworks" } };

  const seen = new Set<number>();
  const artworks: Artwork[] = [];
  for (const raw of data as unknown[]) {
    const artwork = normalizeArtwork(raw);
    if (artwork === null || seen.has(artwork.id)) continue;
    seen.add(artwork.id);
    artworks.push(artwork);
  }

  if (artworks.length === 0) return { ok: false, failure: { kind: "no-artworks" } };
  return { ok: true, value: artworks };
}
