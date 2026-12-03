# AGENTS.md

## Project
Digital Archive — a single-page catalogue that browses and filters artworks from the public
Art Institute of Chicago API (`api.artic.edu`). Vanilla TypeScript, HTML and CSS: no framework,
no bundler. `script.ts` compiles 1:1 to `script.js`, which `index.html` loads as an ES module.
Images come from the AIC IIIF endpoint, which Cloudflare intermittently blocks with 403s
(see README "Known issues"); the placeholder fallback is expected behavior, not a bug.

## Commands
- `npm run build` — compile with `tsc`. `noEmitOnError` is on: a type error leaves the old `script.js` in place.
- `npm run watch` — incremental rebuilds.
- `npx serve .` — preview locally (`file://` may block the ES module).
- No test runner is installed yet (`npm test` is a placeholder).

## Style
- Code, UI text, docs and specs in English.
- Strict TypeScript: `noUncheckedIndexedAccess` (narrow indexed access), `exactOptionalPropertyTypes`
  (use `?:`, never assign `undefined`), `verbatimModuleSyntax` (`import type` for type-only imports).
- Keep data fetching and transformations free of DOM access; rendering lives in separate functions.
- Every DOM handle queried at module load must exist in `index.html`.
- Never edit `script.js` by hand — it is generated.

## Rules
- Before touching code, read `docs/constitution.md` and the active spec in `specs/`.
  If no spec covers the change, or a decision is missing, stop and ask.
- Do not modify anything in `specs/` unless explicitly asked.
- Do not add dependencies (runtime or dev) without first updating the active spec.
- Implement only what the active spec describes; no unrequested features or refactors.

## When finishing any task
1. Run `npm run build` and confirm it completes with no errors.
2. Run the tests if a test runner exists; do not close the task while any test fails.
3. Check the change in the browser via a local server when it affects the UI.
4. Report what changed, which spec item it satisfies, and any deviation or open question.
