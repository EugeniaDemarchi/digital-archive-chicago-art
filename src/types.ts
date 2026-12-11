// Shared types (plan §3.1–§3.3). Types only: this module has no runtime code.

/** An artwork ready to display: every default is already applied by normalize.ts (RF-23–RF-29). */
export type Artwork = {
  id: number;
  /** "Untitled" when missing, empty or whitespace (RF-23). */
  title: string;
  /** Name of the first creator that has one, or "Unknown artist" (RF-24, D13). */
  artist: string;
  /** CMA `type`, or "Unknown type" (RF-25, RF-27). */
  type: string;
  /** Absent when there is no image, so the placeholder is shown (RF-26). */
  imageUrl?: string;
  /** `${title} by ${artist}`, the same for the placeholder (RF-28, RF-29). */
  altText: string;
  /** Always present for fallback works (RF-65, RF-81); filled for live works after the detail request. */
  detail?: ArtworkDetail;
};

/** Detail fields as plain text. Optional fields are omitted, never `undefined`. */
export type ArtworkDetail = {
  /** Full creator line, e.g. "Anne Vallayer-Coster (French, 1744–1818)". */
  artistFull?: string;
  /** Tags stripped, basic entities decoded (Security NFR, Q2). */
  description?: string;
  technique?: string;
  /** CMA `measurements`. */
  dimensions?: string;
  /** CMA `creation_date`. */
  creationDate?: string;
  /** CMA `culture[]` joined with ", ". */
  culture?: string;
};

/** The nine failure types (plan §3.2). The status is carried only where a message needs it (RF-36, RF-37). */
export type Failure =
  | { kind: "offline" }
  | { kind: "unreachable" }
  | { kind: "access-denied" } // 403
  | { kind: "too-many-requests" } // 429
  | { kind: "server-error"; status: number } // 500–599
  | { kind: "unexpected-response"; status: number } // any other non-2xx
  | { kind: "timeout" }
  | { kind: "no-artworks" } // gallery only
  | { kind: "malformed-data" };

/** The failure types a detail request can end in: "no artworks" does not apply to a single artwork (RF-72). */
export type DetailFailure = Exclude<Failure, { kind: "no-artworks" }>;

/**
 * Data functions return a Result instead of throwing (D5). `F` narrows the failures a function can
 * end in, so the compiler rules out the impossible ones (e.g. "no artworks" in a detail, RF-72).
 */
export type Result<T, F extends Failure = Failure> =
  | { ok: true; value: T }
  | { ok: false; failure: F };

// Raw CMA data (plan §1, §3.4). Every field is `unknown`: the API is not trusted, so values are
// narrowed by the type guards in normalize.ts before use (RF-21). Unknown extra keys are allowed.

/** One record as returned by the CMA API or stored in the local fallback. */
export type RawArtwork = {
  id?: unknown;
  title?: unknown;
  type?: unknown;
  technique?: unknown;
  /** Expected: array of `RawCreator`. */
  creators?: unknown;
  /** Expected: string[]. */
  culture?: unknown;
  creation_date?: unknown;
  measurements?: unknown;
  description?: unknown;
  share_license_status?: unknown;
  /** Expected: string[]. */
  artists_tags?: unknown;
  /** Expected: `RawImages`. */
  images?: unknown;
  [key: string]: unknown;
};

/** Expected shape of one element of `RawArtwork.creators`. */
export type RawCreator = {
  description?: unknown;
  role?: unknown;
  [key: string]: unknown;
};

/** Expected shape of `RawArtwork.images`. */
export type RawImages = {
  /** Expected: `{ url: string }`. */
  web?: unknown;
  [key: string]: unknown;
};

/** List endpoint body: `{ info, data: [...] }`. */
export type RawListResponse = {
  data?: unknown;
  [key: string]: unknown;
};

/** Detail endpoint body: `{ data: {...} }`. */
export type RawDetailResponse = {
  data?: unknown;
  [key: string]: unknown;
};

/** Gallery state (plan §3.3). "Unavailable" keeps the live failure so RF-63 can show it later. */
export type GalleryState =
  | { status: "loading" } // RF-30
  | { status: "live"; artworks: Artwork[] }
  | { status: "fallback"; artworks: Artwork[]; failure: Failure; retrying: boolean }
  | { status: "unavailable"; failure: Failure; retrying: boolean }; // RF-58–RF-64

/** The open detail holds its own copy of the artwork, so a successful Retry does not touch it (RF-55). */
export type DetailState = {
  artwork: Artwork;
  phase: "loading" | "loaded" | { failed: DetailFailure };
};
