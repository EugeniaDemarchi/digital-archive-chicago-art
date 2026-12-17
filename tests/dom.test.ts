// T38: every DOM handle in src/ui/dom.ts exists in public/index.html (plan §2, D14; AGENTS.md).
// Static check: dom.ts queries `document` at load, so it cannot be imported in Node (D7, no jsdom).
import { describe, expect, test } from "vitest";
import { readRepoFile } from "./helpers/files.ts";

const domSource = await readRepoFile("src/ui/dom.ts");
const html = await readRepoFile("public/index.html");

const ids = [...domSource.matchAll(/byId\(\s*"([^"]+)"/g)].map((m) => m[1] ?? "");
const classes = [...domSource.matchAll(/byClass\(\s*"([^"]+)"/g)].map((m) => m[1] ?? "");

const htmlIds = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const htmlClasses = new Set([...html.matchAll(/\sclass="([^"]+)"/g)].flatMap((m) => (m[1] ?? "").split(/\s+/)));

describe("src/ui/dom.ts handles", () => {
  test("dom.ts queries handles only through byId / byClass, so this scan sees them all", () => {
    expect(domSource).not.toMatch(/document\.(querySelector|querySelectorAll|getElementsByTagName|getElementsByName)\(/);
    expect(domSource.match(/document\.getElementById\(/g) ?? []).toHaveLength(1); // inside byId
    expect(domSource.match(/document\.getElementsByClassName\(/g) ?? []).toHaveLength(1); // inside byClass
    expect(ids).toEqual(expect.arrayContaining(["gallery", "status", "retry-btn"]));
  });

  test("every id handle exists in public/index.html", () => {
    expect(ids.filter((id) => !htmlIds.has(id)).map((id) => `#${id} missing from public/index.html`)).toEqual([]);
  });

  test("every class handle exists in public/index.html", () => {
    expect(
      classes.filter((c) => !htmlClasses.has(c)).map((c) => `.${c} missing from public/index.html`),
    ).toEqual([]);
  });
});
