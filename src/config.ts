// Configuration values (plan §2). Constants only: no DOM, no I/O.

/** Cleveland Museum of Art open access API (RF-1, RF-5). */
export const CMA_HOST = "openaccess-api.clevelandart.org";
const CMA_ARTWORKS = `https://${CMA_HOST}/api/artworks/`;

/** Number of artworks requested for the gallery (RF-2). */
export const LIMIT = 40;

/** Gallery list: 40 works by women artists that have an image (RF-1–RF-4). */
export const GALLERY_URL = `${CMA_ARTWORKS}?limit=${LIMIT}&female_artists=1&has_image=1`;

/** Detail of one artwork (RF-1, RF-70). */
export function detailUrl(id: number): string {
  return `${CMA_ARTWORKS}${id}`;
}

/** A request attempt with no HTTP response after this long is a timeout (RF-15). */
export const TIMEOUT_MS = 8000;

/** Local fallback, relative to the site (plan §3.4, D12). */
export const FALLBACK_JSON_PATH = "fallback/artworks.json";
export const FALLBACK_IMAGES_PATH = "fallback/images/";

/** Inline image shown when an artwork has no image or its image fails to load (RF-26). */
export const PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='843' height='562' viewBox='0 0 843 562'%3E%3Crect width='843' height='562' fill='%23e8e8e8'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='24' fill='%23999'%3ENo image%3C/text%3E%3C/svg%3E";
