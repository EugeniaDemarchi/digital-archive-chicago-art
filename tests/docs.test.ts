// T50: README.md and package.json name the new data source (spec "Completion criteria": "README.md is
// corrected"). Not an RF: tests are prefixed "Completion criterion:" so the RF grep of T52 ignores them.
import { describe, expect, test } from "vitest";
import { readRepoFile } from "./helpers/files.ts";

const readme = (await readRepoFile("README.md")).replaceAll("\r\n", "\n"); // CRLF or LF on disk
const pkg = JSON.parse(await readRepoFile("package.json")) as Record<string, unknown>;

/** Text of a "## <title>" section, up to the next "## " heading or the end of the file. */
function section(markdown: string, title: string): string {
  const start = markdown.indexOf(`\n## ${title}\n`);
  if (start === -1) return "";
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end === -1 ? undefined : end);
}

// npm rules for an unscoped package name: lowercase, URL-safe, no leading "." or "_", at most 214 chars.
const VALID_NPM_NAME = /^[a-z0-9-~][a-z0-9-._~]*$/;

describe("README.md", () => {
  test("Completion criterion: names the Cleveland Museum of Art and the works by women artists", () => {
    expect(readme).toContain("Cleveland Museum of Art");
    expect(readme).toMatch(/women artists/i);
  });

  test("Completion criterion: contains no Art Institute of Chicago data-source or IIIF 403 text", () => {
    for (const banned of ["Art Institute of Chicago", "artic.edu", "IIIF", "Cloudflare", "403"]) {
      expect(readme, `README still mentions "${banned}"`).not.toContain(banned);
    }
  });

  test('Completion criterion: "Known issues" explains the missing CORS header on some detail records', () => {
    const issues = section(readme, "Known issues");
    expect(issues).not.toBe("");
    expect(issues).toContain("CORS");
    expect(issues).toContain("could not be reached");
    expect(issues).toMatch(/card data/i);
    expect(issues).toMatch(/proxy/i);
  });

  test('Completion criterion: "Getting started" runs npm test and serves public/', () => {
    const start = section(readme, "Getting started");
    expect(start).toContain("npm test");
    expect(start).toContain("npx serve public");
    expect(start).not.toContain("npx serve .");
    expect(readme).not.toMatch(/no test runner/i);
  });

  test('Completion criterion: "Project structure" describes src/, public/, tests/, specs/, docs/ and no script.ts', () => {
    const structure = section(readme, "Project structure");
    for (const folder of ["src/", "data/", "transform/", "state/", "app/", "ui/", "public/", "fallback/", "js/", "tests/", "tools/", "types/", "specs/", "docs/"]) {
      expect(structure, `structure is missing ${folder}`).toContain(folder);
    }
    expect(readme).not.toContain("script.ts");
    expect(readme).not.toContain("script.js");
  });

  test('Completion criterion: "Features" lists the detail fields in order and the failure handling', () => {
    const features = section(readme, "Features");
    expect(features).toContain("Artist, Date, Culture, Technique, Dimensions, Description");
    expect(features).not.toMatch(/style/i);
    expect(features).toMatch(/nine failure types/i);
    expect(features).toContain("Retry");
    expect(features).toMatch(/local fallback/i);
  });
});

describe("package.json", () => {
  test('Completion criterion: "name" is a valid npm package name', () => {
    expect(typeof pkg["name"]).toBe("string");
    const name = pkg["name"] as string;
    expect(name.length).toBeLessThanOrEqual(214);
    expect(name).toMatch(VALID_NPM_NAME);
  });

  test('Completion criterion: "description" names the Cleveland Museum of Art and women artists', () => {
    expect(typeof pkg["description"]).toBe("string");
    const description = pkg["description"] as string;
    expect(description).toContain("Cleveland Museum of Art");
    expect(description).toMatch(/women artists/i);
    expect(description).not.toContain("Chicago");
  });
});
