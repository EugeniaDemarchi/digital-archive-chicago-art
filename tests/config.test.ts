// T8: configuration values (plan §2 `config.ts`, §1 CMA endpoints, §3.4 fallback paths).
import { describe, expect, test } from "vitest";
import {
  CMA_HOST,
  FALLBACK_JSON_PATH,
  GALLERY_URL,
  LIMIT,
  PLACEHOLDER,
  TIMEOUT_MS,
  detailUrl,
} from "../src/config.ts";
import { listRepoFiles, readRepoFile } from "./helpers/files.ts";

const gallery = new URL(GALLERY_URL);

describe("config", () => {
  test("RF-1: the gallery URL points to the CMA open access API list endpoint", () => {
    expect(CMA_HOST).toBe("openaccess-api.clevelandart.org");
    expect(gallery.protocol).toBe("https:");
    expect(gallery.host).toBe(CMA_HOST);
    expect(gallery.pathname).toBe("/api/artworks/");
  });

  test("RF-1: the detail URL points to the CMA record of the given id", () => {
    const detail = new URL(detailUrl(146148));
    expect(detail.protocol).toBe("https:");
    expect(detail.host).toBe(CMA_HOST);
    expect(detail.pathname).toBe("/api/artworks/146148");
  });

  test("RF-2: the gallery requests 40 artworks", () => {
    expect(LIMIT).toBe(40);
    expect(gallery.searchParams.get("limit")).toBe("40");
  });

  test("RF-3: the gallery requests only works by women artists", () => {
    expect(gallery.searchParams.get("female_artists")).toBe("1");
  });

  test("RF-4: the gallery requests only works with an image", () => {
    expect(gallery.searchParams.get("has_image")).toBe("1");
  });

  test("RF-5: no configured URL uses the Art Institute of Chicago API", () => {
    for (const url of [GALLERY_URL, detailUrl(1)]) {
      expect(url).not.toContain("artic.edu");
    }
  });

  // T42 static scan: every file under src/ and public/ (site, fallback data, generated js/ if built).
  test("RF-5, RF-89: no file in src/ or public/ mentions artic.edu", async () => {
    const files = [...(await listRepoFiles("src")), ...(await listRepoFiles("public"))];
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const file of files) {
      if ((await readRepoFile(file)).includes("artic.edu")) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  test("RF-15: a request attempt is abandoned after 8 seconds", () => {
    expect(TIMEOUT_MS).toBe(8000);
  });

  test("RF-31: the local fallback is a same-site relative path", () => {
    expect(FALLBACK_JSON_PATH).toBe("fallback/artworks.json");
  });

  test("RF-26: the placeholder is an inline image that needs no network request", () => {
    expect(PLACEHOLDER.startsWith("data:image/svg+xml,")).toBe(true);
  });
});
