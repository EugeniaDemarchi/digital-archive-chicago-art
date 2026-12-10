// Raw CMA record → Artwork (plan §3.1, D13). Pure functions: no I/O, no DOM.
// Raw data arrives as `unknown` and is narrowed here by hand-written type guards; defaults are
// applied once, so rendering never decides on fallbacks.
import type { Artwork, RawArtwork, RawCreator, RawImages } from "../types.ts";

const DEFAULT_TITLE = "Untitled";
const DEFAULT_ARTIST = "Unknown artist";
const DEFAULT_TYPE = "Unknown type";

/** A plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The trimmed text, or `null` when the value is not a string or is blank. */
function nonBlankText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text === "" ? null : text;
}

function hasNumericId(record: RawArtwork): record is RawArtwork & { id: number } {
  return typeof record.id === "number" && Number.isFinite(record.id);
}

/** A creator's name: its description up to " (", where nationality and dates start. */
function creatorName(creator: unknown): string | null {
  if (!isRecord(creator)) return null;
  const description = (creator as RawCreator).description;
  if (typeof description !== "string") return null;
  // Cut before trimming, so a line that starts with " (" has no name left.
  const cut = description.indexOf(" (");
  return nonBlankText(cut === -1 ? description : description.slice(0, cut));
}

/** Name of the first creator that has a usable one (D13). */
function artistName(creators: unknown): string | null {
  if (!Array.isArray(creators)) return null;
  for (const creator of creators as unknown[]) {
    const name = creatorName(creator);
    if (name !== null) return name;
  }
  return null;
}

/** `images.web.url`, or `null` when the record has no usable image. */
function webImageUrl(images: unknown): string | null {
  if (!isRecord(images)) return null;
  const web = (images as RawImages).web;
  if (!isRecord(web)) return null;
  return nonBlankText(web["url"]);
}

/**
 * Card fields of one raw record, with defaults applied (RF-23–RF-26, RF-28, RF-29).
 * Returns `null` for a record without a numeric id, which is discarded (RF-21).
 */
export function normalizeArtwork(raw: unknown): Artwork | null {
  if (!isRecord(raw)) return null;
  const record: RawArtwork = raw;
  if (!hasNumericId(record)) return null;

  const title = nonBlankText(record.title) ?? DEFAULT_TITLE;
  const artist = artistName(record.creators) ?? DEFAULT_ARTIST;
  const type = nonBlankText(record.type) ?? DEFAULT_TYPE;
  const imageUrl = webImageUrl(record.images);

  const artwork: Artwork = {
    id: record.id,
    title,
    artist,
    type,
    altText: `${title} by ${artist}`,
  };
  if (imageUrl !== null) artwork.imageUrl = imageUrl;
  return artwork;
}
