// T42: Security NFR — text from the source or the fallback is always plain text, never HTML.
// (1) Static scan: src/ has no API that parses a string as HTML, so renderers can only use
//     textContent and attributes. (2) An HTML payload passes through normalize and view as inert text.
import { describe, expect, test } from "vitest";
import { initialState, reduce } from "../src/state/gallery-state.ts";
import { normalizeArtwork, normalizeDetail } from "../src/transform/normalize.ts";
import { cardView, detailView } from "../src/transform/view.ts";
import type { Artwork } from "../src/types.ts";
import { listRepoFiles, readRepoFile } from "./helpers/files.ts";

const HTML_SINKS = [
  "innerHTML",
  "outerHTML",
  "insertAdjacentHTML",
  "document.write",
  "DOMParser",
  "createContextualFragment",
];

const PAYLOAD = "<img src=x onerror=alert(1)>";

describe("Security NFR", () => {
  test("Security NFR: no file in src/ uses an API that interprets a string as HTML", async () => {
    const files = await listRepoFiles("src");
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const file of files) {
      const source = await readRepoFile(file);
      for (const sink of HTML_SINKS) {
        if (source.includes(sink)) offenders.push(`${file}: ${sink}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("Security NFR: an HTML title and artist reach the card view as the same literal text", () => {
    const artwork = normalizeArtwork({
      id: 1,
      title: PAYLOAD,
      creators: [{ description: PAYLOAD, role: "artist" }],
      type: PAYLOAD,
    });
    expect(artwork).not.toBeNull();
    const card = cardView(artwork as Artwork);
    expect(card.title).toBe(PAYLOAD);
    expect(card.artist).toBe(PAYLOAD);
    expect(card.type).toBe(PAYLOAD);
    expect(card.alt).toBe(`${PAYLOAD} by ${PAYLOAD}`);
  });

  test("Security NFR: an HTML description reaches the detail view as plain text without tags", () => {
    const detail = normalizeDetail({
      id: 1,
      description: `Still life ${PAYLOAD}<script>alert(1)</script> &lt;b&gt;bold&lt;/b&gt;`,
    });
    const artwork: Artwork = {
      id: 1,
      title: "Untitled",
      artist: "Unknown artist",
      type: "Painting",
      altText: "Untitled by Unknown artist",
    };
    const opened = reduce(initialState, { type: "detail-opened", artwork });
    const loaded = reduce(opened, { type: "detail-loaded", request: opened.detailRequest, detail });
    const view = detailView(loaded);
    const description = view?.details?.find((field) => field.label === "Description")?.value;
    // Tags are removed; decoded entities stay as visible characters, shown with textContent.
    expect(description).toBe("Still life alert(1) <b>bold</b>");
    expect(description).not.toContain("<img");
    expect(description).not.toContain("<script");
  });
});
