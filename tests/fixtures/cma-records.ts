// Hand-written raw CMA records (plan §1, §3.4, §7). Shapes follow the live API; values are made up
// except where noted. Typed as `unknown` on purpose: normalize.ts must narrow them itself.

/** A complete record, modeled on CMA 146148. */
export const completeRecord: unknown = {
  id: 146148,
  accession_number: "1971.47",
  title: "Basket of Plums",
  type: "Painting",
  technique: "oil on canvas",
  creators: [
    { description: "Anne Vallayer-Coster (French, 1744–1818)", role: "artist" },
    { description: "Second Creator (American, 1900–1980)", role: "artist" },
  ],
  culture: ["France"],
  creation_date: "1769",
  measurements: "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)",
  description: "A still life.",
  share_license_status: "CC0",
  artists_tags: ["female"],
  images: {
    web: {
      url: "https://openaccess-cdn.clevelandart.org/1971.47/1971.47_web.jpg",
      width: "786",
      height: "600",
      filesize: "120000",
    },
  },
};

/** Only an id: every display field falls back to its default. */
export const bareRecord: unknown = { id: 1 };

/** Builds a variant of the complete record with some fields replaced or removed (`undefined` removes). */
export function recordWith(changes: Record<string, unknown>): unknown {
  const base = { ...(completeRecord as Record<string, unknown>) };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete base[key];
    else base[key] = value;
  }
  return base;
}
