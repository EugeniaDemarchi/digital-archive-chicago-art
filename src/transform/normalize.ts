// Raw CMA record → Artwork and ArtworkDetail (plan §3.1, D13, Q2). Pure functions: no I/O, no DOM.
// Raw data arrives as `unknown` and is narrowed here by hand-written type guards; defaults are
// applied once, so rendering never decides on fallbacks. Every value returned is plain text.
import type { Artwork, ArtworkDetail, RawArtwork, RawCreator, RawImages } from "../types.ts";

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

type NamedCreator = { name: string; fullLine: string };

/** A creator's name (its description up to " (", where nationality and dates start) and full line. */
function namedCreator(creator: unknown): NamedCreator | null {
  if (!isRecord(creator)) return null;
  const description = (creator as RawCreator).description;
  if (typeof description !== "string") return null;
  // Cut before trimming, so a line that starts with " (" has no name left.
  const cut = description.indexOf(" (");
  const name = nonBlankText(cut === -1 ? description : description.slice(0, cut));
  return name === null ? null : { name, fullLine: description.trim() };
}

/** The first creator that has a usable name (D13): its name is shown, its full line in the detail. */
function firstNamedCreator(creators: unknown): NamedCreator | null {
  if (!Array.isArray(creators)) return null;
  for (const creator of creators as unknown[]) {
    const named = namedCreator(creator);
    if (named !== null) return named;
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
  const artist = firstNamedCreator(record.creators)?.name ?? DEFAULT_ARTIST;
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

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00A0",
};

/** Decodes basic named and numeric entities in a single pass, so "&amp;lt;" becomes "&lt;" (Q2). */
function decodeBasicEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity: string, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
  });
}

/** CMA descriptions may contain inline HTML: tags are stripped, then entities decoded (Q2). */
function plainDescription(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return nonBlankText(decodeBasicEntities(value.replace(/<[^>]*>/g, "")));
}

/** CMA `culture[]`: non-blank text entries joined with ", ". */
function joinedCulture(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const parts = (value as unknown[])
    .map(nonBlankText)
    .filter((part): part is string => part !== null);
  return parts.length === 0 ? null : parts.join(", ");
}

/**
 * Detail fields of one raw record as plain text (RF-81, Security NFR). A field with no usable
 * value is omitted, never set to `undefined`.
 */
export function normalizeDetail(raw: unknown): ArtworkDetail {
  const detail: ArtworkDetail = {};
  if (!isRecord(raw)) return detail;
  const record: RawArtwork = raw;

  const artistFull = firstNamedCreator(record.creators)?.fullLine ?? null;
  const description = plainDescription(record.description);
  const technique = nonBlankText(record.technique);
  const dimensions = nonBlankText(record.measurements);
  const creationDate = nonBlankText(record.creation_date);
  const culture = joinedCulture(record.culture);

  if (artistFull !== null) detail.artistFull = artistFull;
  if (description !== null) detail.description = description;
  if (technique !== null) detail.technique = technique;
  if (dimensions !== null) detail.dimensions = dimensions;
  if (creationDate !== null) detail.creationDate = creationDate;
  if (culture !== null) detail.culture = culture;
  return detail;
}
