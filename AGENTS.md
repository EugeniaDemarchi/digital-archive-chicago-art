# AGENTS.md

## Project
Digital Archive — a single-page catalogue that browses and filters works by women artists from the
Cleveland Museum of Art open access API (`openaccess-api.clevelandart.org`). Vanilla TypeScript, HTML
and CSS: no framework, no bundler. The TypeScript in `src/` compiles 1:1 to `public/js/`, and
`public/index.html` loads `js/main.js` as an ES module. `public/` is the deployed site.
Some detail records come back without a CORS header (see README "Known issues"); the "could not be reached" detail message is expected behavior, not a bug.

## Commands
- `npm test` — type-check `src/`, `tests/`, `tools/` and `types/`, then run the vitest suite.
- `npm run build` — compile `src/` to `public/js/` with `tsc`. `noEmitOnError` is on: a type error leaves the old `public/js/` in place.
- `npm run watch` — incremental rebuilds.
- `npx serve public` — preview locally (`file://` may block the ES module).

## Style
- Code, UI text, docs and specs in English.
- Strict TypeScript: `noUncheckedIndexedAccess` (narrow indexed access), `exactOptionalPropertyTypes`
  (use `?:`, never assign `undefined`), `verbatimModuleSyntax` (`import type` for type-only imports).
- Keep data fetching and transformations free of DOM access; rendering lives in separate functions.
- Every DOM handle queried at module load must exist in `public/index.html`.
- Never edit `public/js/` by hand — it is generated.

## Rules
- Before touching code, read `docs/constitution.md` and the active spec in `specs/`.
  If no spec covers the change, or a decision is missing, stop and ask.
- Do not modify anything in `specs/` unless explicitly asked.
- Confirmed decisions are recorded in specs/ (ask first before editing), never only in assistant memory.
- Dependencies the constitution allows (`typescript`, `vitest`) need no spec change; any other dependency
  (runtime or dev) requires updating the active spec first.
- Implement only what the active spec describes; no unrequested features or refactors.

## When finishing any task
1. Run `npm run build` and confirm it completes with no errors.
2. Run `npm test`; do not close the task while any test fails.
3. Check the change in the browser via a local server when it affects the UI.
4. Report what changed, which spec item it satisfies, and any deviation or open question.
