// T20: local fallback loader (plan §3.4, D12).
import { describe, expect, test, vi } from "vitest";
import { FALLBACK_JSON_PATH } from "../src/config.ts";
import { loadFallback } from "../src/data/fallback.ts";
import type { FallbackDeps } from "../src/data/fallback.ts";
import { completeRecord, recordWith } from "./fixtures/cma-records.ts";

/** A fallback record as written by the selection script: local image path (plan §3.4). */
const localRecord = recordWith({
  images: { web: { url: "fallback/images/146148.jpg" } },
  source_image_url: "https://openaccess-cdn.clevelandart.org/1971.47/1971.47_web.jpg",
});

const fileBody = (artworks: unknown) =>
  JSON.stringify({
    schemaVersion: 1,
    generatedAt: "2026-12-10",
    query: "female_artists=1&cc0=1&has_image=1&limit=1000",
    artworks,
  });

function depsServing(answer: () => Promise<Response>): FallbackDeps {
  return { fetch: vi.fn(answer) };
}

const serving = (body: string, status = 200) =>
  depsServing(async () => new Response(body, { status }));

describe("loadFallback", () => {
  test("RF-31: the fallback file is requested from its path relative to the site", async () => {
    const deps = serving(fileBody([localRecord]));
    await loadFallback(deps);
    expect(vi.mocked(deps.fetch).mock.calls[0]?.[0]).toBe(FALLBACK_JSON_PATH);
  });

  test("RF-31: a valid file ⇒ its artworks, normalized like live data", async () => {
    const artworks = await loadFallback(serving(fileBody([localRecord])));
    expect(artworks).toHaveLength(1);
    expect(artworks?.[0]).toMatchObject({
      id: 146148,
      title: "Basket of Plums",
      artist: "Anne Vallayer-Coster",
      type: "Painting",
      imageUrl: "fallback/images/146148.jpg",
      altText: "Basket of Plums by Anne Vallayer-Coster",
    });
  });

  test("RF-65: every fallback artwork carries its detail", async () => {
    const artworks = await loadFallback(serving(fileBody([localRecord])));
    expect(artworks?.[0]?.detail).toEqual({
      artistFull: "Anne Vallayer-Coster (French, 1744–1818)",
      description: "A still life.",
      technique: "oil on canvas",
      dimensions: "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)",
      creationDate: "1769",
      culture: "France",
    });
  });

  test("RF-65: the detail belongs to its own record, in file order", async () => {
    const second = recordWith({ id: 2, title: "Second", technique: "watercolor" });
    const artworks = await loadFallback(serving(fileBody([localRecord, second])));
    expect(artworks?.map((artwork) => [artwork.id, artwork.detail?.technique])).toEqual([
      [146148, "oil on canvas"],
      [2, "watercolor"],
    ]);
  });

  test("RF-31: records without a numeric id are discarded and duplicate ids keep the first", async () => {
    const duplicate = recordWith({ title: "Duplicate" });
    const artworks = await loadFallback(serving(fileBody([{ title: "No id" }, localRecord, duplicate])));
    expect(artworks?.map((artwork) => artwork.title)).toEqual(["Basket of Plums"]);
  });

  test("RF-58: the file cannot be loaded (network error) ⇒ unavailable", async () => {
    const deps = depsServing(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await loadFallback(deps)).toBeNull();
  });

  test("RF-58: the file cannot be loaded (non-2xx) ⇒ unavailable", async () => {
    for (const status of [404, 403, 500]) {
      expect(await loadFallback(serving(fileBody([localRecord]), status)), String(status)).toBeNull();
    }
  });

  test("RF-58: the file cannot be read (invalid JSON) ⇒ unavailable", async () => {
    for (const body of ["<html>Not found</html>", "", '{"artworks": ['] ) {
      expect(await loadFallback(serving(body)), JSON.stringify(body)).toBeNull();
    }
  });

  test("RF-58: the file cannot be read (body stream fails) ⇒ unavailable", async () => {
    const body = new ReadableStream<Uint8Array>({
      pull() {
        throw new Error("connection dropped");
      },
    });
    expect(await loadFallback(depsServing(async () => new Response(body)))).toBeNull();
  });

  test("RF-58: the file has no artworks list ⇒ unavailable", async () => {
    for (const body of [{}, [], null, 7, { artworks: null }, { artworks: {} }, { data: [completeRecord] }]) {
      expect(await loadFallback(serving(JSON.stringify(body))), JSON.stringify(body)).toBeNull();
    }
  });

  test("RF-58: the file contains no artworks (empty, or none with an id) ⇒ unavailable", async () => {
    expect(await loadFallback(serving(fileBody([])))).toBeNull();
    expect(await loadFallback(serving(fileBody([{ title: "No id" }, "text", null])))).toBeNull();
  });
});
