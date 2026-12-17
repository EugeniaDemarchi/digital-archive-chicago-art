// T10: raw CMA record → Artwork card fields (plan §3.1, D13).
import { describe, expect, test } from "vitest";
import { normalizeArtwork, normalizeDetail } from "../src/transform/normalize.ts";
import { bareRecord, completeRecord, recordWith } from "./fixtures/cma-records.ts";

describe("normalizeArtwork", () => {
  test("RF-23–RF-28: a complete record keeps its own values", () => {
    expect(normalizeArtwork(completeRecord)).toEqual({
      id: 146148,
      title: "Basket of Plums",
      artist: "Anne Vallayer-Coster",
      type: "Painting",
      imageUrl: "https://openaccess-cdn.clevelandart.org/1971.47/1971.47_web.jpg",
      altText: "Basket of Plums by Anne Vallayer-Coster",
    });
  });

  test("RF-21: a record without a numeric id is rejected", () => {
    const rejected: unknown[] = [
      recordWith({ id: undefined }),
      recordWith({ id: null }),
      recordWith({ id: "146148" }),
      recordWith({ id: Number.NaN }),
      null,
      "146148",
      [completeRecord],
    ];
    for (const raw of rejected) {
      expect(normalizeArtwork(raw)).toBeNull();
    }
  });

  test('RF-23: a missing, empty, whitespace or non-text title is "Untitled"', () => {
    for (const title of [undefined, "", "   ", 42]) {
      expect(normalizeArtwork(recordWith({ title }))?.title).toBe("Untitled");
    }
  });

  test("RF-23: surrounding whitespace is removed from a title", () => {
    expect(normalizeArtwork(recordWith({ title: "  Basket of Plums " }))?.title).toBe(
      "Basket of Plums",
    );
  });

  test("RF-24: the artist is the first creator's name, up to the nationality and dates (D13)", () => {
    expect(normalizeArtwork(completeRecord)?.artist).toBe("Anne Vallayer-Coster");
    const noParenthesis = recordWith({ creators: [{ description: "Mary Cassatt", role: "artist" }] });
    expect(normalizeArtwork(noParenthesis)?.artist).toBe("Mary Cassatt");
  });

  test("RF-24: creators without a usable name are skipped until one has a name (D13)", () => {
    const creators: unknown[] = [
      null,
      { role: "artist" },
      { description: "   ", role: "artist" },
      { description: " (French, 1744–1818)", role: "artist" },
      { description: "Berthe Morisot (French, 1841–1895)", role: "artist" },
      { description: "Mary Cassatt (American, 1844–1926)", role: "artist" },
    ];
    expect(normalizeArtwork(recordWith({ creators }))?.artist).toBe("Berthe Morisot");
  });

  test('RF-24: no creator with a usable name is "Unknown artist"', () => {
    const creatorsVariants: unknown[] = [
      undefined,
      [],
      "Anne Vallayer-Coster",
      [{ role: "artist" }],
      [{ description: "   ", role: "artist" }],
      [{ description: " (French, 1744–1818)", role: "artist" }],
      [null],
      [null, { description: 7 }, { description: "  " }, { description: " (Dutch)" }],
    ];
    for (const creators of creatorsVariants) {
      expect(normalizeArtwork(recordWith({ creators }))?.artist).toBe("Unknown artist");
    }
  });

  test('RF-25: a missing, empty or non-text type is "Unknown type"', () => {
    for (const type of [undefined, "", "  ", 3]) {
      expect(normalizeArtwork(recordWith({ type }))?.type).toBe("Unknown type");
    }
  });

  test("RF-26: no image means no imageUrl property at all", () => {
    const imagesVariants: unknown[] = [
      undefined,
      null,
      {},
      { web: null },
      { web: {} },
      { web: { url: "" } },
      { web: { url: 7 } },
    ];
    for (const images of imagesVariants) {
      const artwork = normalizeArtwork(recordWith({ images }));
      expect(artwork).not.toBeNull();
      expect(artwork !== null && "imageUrl" in artwork).toBe(false);
    }
  });

  test('RF-28: alt text is "<title> by <artist>" with defaults applied', () => {
    expect(normalizeArtwork(bareRecord)).toEqual({
      id: 1,
      title: "Untitled",
      artist: "Unknown artist",
      type: "Unknown type",
      altText: "Untitled by Unknown artist",
    });
  });

  test("RF-29: a work shown with the placeholder gets the same alt text as with an image", () => {
    const withImage = normalizeArtwork(completeRecord);
    const withoutImage = normalizeArtwork(recordWith({ images: undefined }));
    expect(withoutImage?.altText).toBe("Basket of Plums by Anne Vallayer-Coster");
    expect(withoutImage?.altText).toBe(withImage?.altText);
  });
});

// T11: detail fields as plain text (plan §3.1, D13, Q2).
describe("normalizeDetail", () => {
  const XSS = "<img src=x onerror=alert(1)>";

  test("RF-81: every detail field is mapped from the raw record", () => {
    expect(normalizeDetail(completeRecord)).toEqual({
      artistFull: "Anne Vallayer-Coster (French, 1744–1818)",
      description: "A still life.",
      technique: "oil on canvas",
      dimensions: "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)",
      creationDate: "1769",
      culture: "France",
    });
  });

  test("RF-81: the full artist line belongs to the same creator as the displayed name (D13)", () => {
    const raw = recordWith({
      creators: [
        { description: " (French, 1744–1818)", role: "artist" },
        { description: "Berthe Morisot (French, 1841–1895)", role: "artist" },
      ],
    });
    expect(normalizeArtwork(raw)?.artist).toBe("Berthe Morisot");
    expect(normalizeDetail(raw).artistFull).toBe("Berthe Morisot (French, 1841–1895)");
  });

  test('RF-81: culture values are joined with ", ", skipping blank or non-text entries', () => {
    const raw = recordWith({ culture: ["France", "  ", 3, " Netherlands "] });
    expect(normalizeDetail(raw).culture).toBe("France, Netherlands");
  });

  test("RF-81: missing, blank or wrongly typed fields are omitted, never undefined", () => {
    const raw = recordWith({
      creators: [{ description: "  " }],
      description: "   ",
      technique: 5,
      measurements: undefined,
      creation_date: null,
      culture: "France",
    });
    const detail = normalizeDetail(raw);
    expect(detail).toEqual({});
    expect(Object.keys(detail)).toEqual([]);
    expect(normalizeDetail(bareRecord)).toEqual({});
    expect(normalizeDetail(null)).toEqual({});
  });

  test("Security: description tags are stripped, keeping their text (Q2)", () => {
    const raw = recordWith({ description: "A <em>still</em> life, <b>c.</b> 1769." });
    expect(normalizeDetail(raw).description).toBe("A still life, c. 1769.");
  });

  test("Security: basic entities in the description are decoded once", () => {
    const raw = recordWith({
      description: "Fish &amp; chips &lt;b&gt; &quot;q&quot; &#39;a&apos; &#233; &#xE9; &amp;lt;",
    });
    expect(normalizeDetail(raw).description).toBe(
      "Fish & chips <b> \"q\" 'a' é é &lt;",
    );
  });

  test("Security: an HTML payload in the description comes back as inert text", () => {
    const stripped = normalizeDetail(recordWith({ description: `Before ${XSS} after` }));
    expect(stripped.description).toBe("Before  after");

    // Encoded markup is decoded to literal characters: plain text that the UI shows with textContent.
    const encoded = normalizeDetail(
      recordWith({ description: "&lt;img src=x onerror=alert(1)&gt;" }),
    );
    expect(encoded.description).toBe(XSS);
    expect(typeof encoded.description).toBe("string");
  });

  test("Security: an HTML payload in any other field is kept as a plain string", () => {
    const raw = recordWith({
      creators: [{ description: XSS }],
      technique: XSS,
      measurements: XSS,
      creation_date: XSS,
      culture: [XSS],
    });
    expect(normalizeDetail(raw)).toEqual({
      artistFull: XSS,
      technique: XSS,
      dimensions: XSS,
      creationDate: XSS,
      culture: XSS,
      description: "A still life.",
    });
  });
});
