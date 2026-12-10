// Gallery list validation and cleaning, categories and filters (plan §5, §3.3). Pure functions: no I/O, no DOM.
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

/** The category that means "no category filter" (plan §3.3). */
export const ALL_CATEGORIES = "All";

/**
 * Distinct artwork types, in order of first appearance. "Unknown type" appears only when an
 * artwork has it, because normalize.ts applies that default (RF-27). "All" is not included.
 */
export function getCategories(artworks: readonly Artwork[]): string[] {
  return [...new Set(artworks.map((artwork) => artwork.type))];
}

/**
 * Search (title or artist, case-insensitive, trimmed) and category filter over any list, live or
 * fallback (RF-38). An empty search or "All" does not filter.
 */
export function filterArtworks(
  artworks: readonly Artwork[],
  search: string,
  category: string,
): Artwork[] {
  const query = search.trim().toLowerCase();
  return artworks.filter(
    (artwork) =>
      (category === ALL_CATEGORIES || artwork.type === category) &&
      (query === "" ||
        artwork.title.toLowerCase().includes(query) ||
        artwork.artist.toLowerCase().includes(query)),
  );
}

/** Keeps the selected category if the new list has it (RF-53), otherwise selects "All" (RF-54). */
export function keepOrResetCategory(category: string, artworks: readonly Artwork[]): string {
  if (category === ALL_CATEGORIES) return category;
  return getCategories(artworks).includes(category) ? category : ALL_CATEGORIES;
}
