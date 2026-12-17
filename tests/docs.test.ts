// T50: README.md and package.json name the new data source (spec "Completion criteria": "README.md is
// corrected"). Not an RF: tests are prefixed "Completion criterion:" so the RF grep of T52 ignores them.
import { describe, expect, test } from "vitest";
import { readRepoFile } from "./helpers/files.ts";

const readme = (await readRepoFile("README.md")).replaceAll("\r\n", "\n"); // CRLF or LF on disk
const agents = (await readRepoFile("AGENTS.md")).replaceAll("\r\n", "\n");
const pkg =JSON.parse(await readRepoFile("package.json")) as Record<string, unknown>;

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

// T51: AGENTS.md (spec "Completion criteria": "AGENTS.md is updated"; plan §8, decisions Q1 and Q4).
describe("AGENTS.md", () => {
  test("Completion criterion: names the Cleveland Museum of Art and has no AIC or IIIF 403 note", () => {
    expect(agents).toContain("Cleveland Museum of Art");
    for (const banned of ["Art Institute of Chicago", "artic.edu", "AIC", "IIIF", "Cloudflare", "403"]) {
      expect(agents, `AGENTS.md still mentions "${banned}"`).not.toContain(banned);
    }
  });

  test("Q4: describes src/ → public/js/, with no reference to script.ts or script.js", () => {
    expect(agents).toContain("src/");
    expect(agents).toContain("public/js/");
    expect(agents).not.toContain("script.ts");
    expect(agents).not.toContain("script.js");
  });

  test("Q4: says never to edit public/js/", () => {
    expect(agents).toMatch(/never edit[^\n]*`public\/js\/`/i);
  });

  test("Q4: previews with npx serve public", () => {
    expect(agents).toContain("npx serve public");
    expect(agents).not.toContain("npx serve .");
  });

  test("Q4: npm test runs vitest, and no placeholder note remains", () => {
    expect(agents).toMatch(/`npm test`[^\n]*vitest/i);
    expect(agents).not.toMatch(/placeholder|no test runner|if a test runner exists/i);
  });

  test("Q1: only dependencies the constitution does not allow require updating the active spec first", () => {
    const rule = agents.split("\n").find((line) => /dependenc/i.test(line) && /constitution/i.test(line));
    expect(rule, "no dependency rule that refers to the constitution").toBeDefined();
    expect(agents).not.toContain("Do not add dependencies (runtime or dev) without first updating the active spec.");
  });

  test('Points to the README "Known issues" CORS note, so the detail message is not treated as a bug', () => {
    const project = section(agents, "Project");
    expect(project).toContain("CORS");
    expect(project).toContain('README "Known issues"');
  });

  test("Rules: confirmed decisions are recorded in specs/, never only in assistant memory", () => {
    const rules = section(agents, "Rules");
    expect(rules).toContain(
      "Confirmed decisions are recorded in specs/ (ask first before editing), never only in assistant memory.",
    );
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
