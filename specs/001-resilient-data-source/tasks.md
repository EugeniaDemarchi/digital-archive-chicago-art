# Tasks 001 — Resilient data source

**Status:** Approved.
**Spec:** [spec.md](spec.md) (approved) · **Plan:** [plan.md](plan.md) (approved) · **Constitution:** [docs/constitution.md](../../docs/constitution.md) v0.1.0

Rules for every task:
- Each task takes under 30 minutes and depends only on tasks above it.
- `[MANUAL]` tasks are done by hand by the project owner, not by the agent.
- Every test name starts with the RF it proves (`"RF-15: …"`, plan §7).
- A task is not closed while `npm test` fails (constitution principle 4), from T1 onwards.
- "Covers" lists the spec items the task implements or proves. "—" means the task is infrastructure.

---

## Phase 0 — Project setup and migration

- [x] **T1 — Prepare the project without changing site behavior**
  Covers: — (plan §6.1, D1–D3, D16, decision Q1)
  - `package.json`: `"type": "module"`, `"engines": { "node": ">=26" }`, dev dependency `vitest`; scripts
    `test` (`tsc -p tsconfig.json --noEmit && vitest run`), `build` (`tsc -p tsconfig.build.json`), `watch`.
  - `tsconfig.json` (base, `noEmit`): `module`/`moduleResolution: "nodenext"`, `target: "ES2022"`,
    `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `rewriteRelativeImportExtensions`, `erasableSyntaxOnly`,
    and every strict option already in place. Includes `src`, `tests`, `tools`, `types`.
  - `tsconfig.build.json` extends the base; for now it still compiles `script.ts` to `script.js` in place.
  - Create the empty folders `src/`, `tests/fixtures/`, `tools/fallback/`, `types/` (with `.gitkeep`).
  - One temporary smoke test `tests/smoke.test.ts` (removed in T8).
  Done when: `npm install`, `npm test` and `npm run build` all succeed, and `npx serve .` shows the gallery
  exactly as before (same artworks, filters, modal, image fallback).

- [x] **T2 — Ignore local Claude settings**
  Covers: —
  - Add `.claude/settings.local.json` to `.gitignore`.
  Done when: `git check-ignore .claude/settings.local.json` prints the path.

- [x] **T3 — Move the site into `public/` and the source into `src/`**
  Covers: — (plan §6.1, §6.2, D4)
  - `git mv` `index.html`, `style.css`, `site.webmanifest`, `favicon.ico`, `assets/` into `public/`.
  - `git mv script.ts src/main.ts` (content unchanged); `git rm` `script.js` and any `.d.ts`/`.map` leftovers.
  - `tsconfig.build.json`: `rootDir: "src"`, `outDir: "public/js"`, source maps on, no declarations.
  - `public/index.html` loads `<script type="module" src="js/main.js">`; `.gitignore` adds `public/js/`.
  Done when: `npm run build` emits `public/js/main.js`; `npx serve public` shows the gallery as before
  with no 404 in the network panel.

- [x] **T4 — Netlify configuration**
  Covers: — (plan §6.2, D16)
  - `netlify.toml`: `command = "npm test && npm run build"`, `publish = "public"`, `NODE_VERSION = "26"`.
  Done when: `netlify.toml` matches plan §6.2 and `npm test && npm run build` succeeds locally.

- [x] **T5 — Extract the existing image loader and menu (module-loading smoke check)**
  Covers: — (plan §2 `ui/image-loader.ts`, `ui/menu.ts`; spec "Out of scope": image retry unchanged)
  - Move `loadImageWithRetry` to `src/ui/image-loader.ts` and the mobile menu / scroll buttons to
    `src/ui/menu.ts`, unchanged; `src/main.ts` imports them with `.ts` specifiers.
  Done when: emitted `public/js/main.js` imports `./ui/image-loader.js` and `./ui/menu.js`; the page loads
  with no 404; image retry, placeholder and mobile menu behave as before.

- [x] **T6 — Minimal Node typings and test file helpers**
  Covers: — (plan D17)
  - `types/node-min.d.ts` declaring only the Node members the tests and tools use (`node:fs/promises`,
    `node:path`, `node:url`, `process`).
  - `tests/helpers/files.ts`: read a file and list files under a folder, relative to the repo root.
  Done when: `npm test` typechecks `types/` and `tests/`; the browser build does not include `types/`.

## Phase 1 — Types and pure transformations

- [x] **T7 — Shared types**
  Covers: supports RF-7–RF-20, RF-23–RF-29 (plan §3.1–§3.3)
  - `src/types.ts`: `Artwork`, `ArtworkDetail`, `Failure` (9 kinds), `Result<T>`, raw CMA record types
    (`unknown`-friendly), `GalleryState`, `DetailState`. Types only.
  Done when: `npm test` typechecks; `Failure["kind"]` has exactly the nine kinds of plan §3.2.

- [x] **T8 — Configuration**
  Covers: RF-1, RF-2, RF-3, RF-4, RF-5 (config part), RF-15 (value)
  - `src/config.ts`: CMA list and detail URLs, `LIMIT = 40`, `TIMEOUT_MS = 8000`, fallback paths, placeholder.
  - `tests/config.test.ts`: gallery URL has the CMA host, `limit=40`, `female_artists=1`, `has_image=1`.
  - Delete `tests/smoke.test.ts`.
  Done when: `config.test.ts` passes with tests named `RF-1:` to `RF-4:` and `RF-15:`.

- [x] **T9 — Classify HTTP status**
  Covers: RF-11, RF-12, RF-13, RF-14
  - `src/transform/classify.ts` + `tests/classify.test.ts` (403, 429, 500, 503, 599, 404, 301, 418).
  Done when: `classify.test.ts` passes with tests named `RF-11:` to `RF-14:`.

- [x] **T10 — Normalize an artwork (card fields)**
  Covers: RF-23, RF-24, RF-25, RF-26, RF-28, RF-29, RF-21 (record without numeric id rejected)
  - `src/transform/normalize.ts`: type guards over `unknown`; title / artist (first creator with a usable name, up to ` (`, D13) /
    type defaults; `imageUrl` omitted when no image; `altText = "<title> by <artist>"`.
  - Hand-written fixtures in `tests/fixtures/`; `tests/normalize.test.ts`.
  Done when: tests pass for missing / `""` / `"   "` title, no creators, no type, no image, alt text with defaults.

- [x] **T11 — Normalize detail fields as plain text**
  Covers: RF-81 (mapping), Security NFR (text part)
  - `normalize.ts`: `ArtworkDetail` (artistFull, description, technique, dimensions, creationDate,
    culture joined with ", "); description tags stripped and basic entities decoded (Q2). Optional fields omitted, never `undefined`.
  Done when: `normalize.test.ts` covers every detail field, culture join, `<em>` stripped, and
  `<img src=x onerror=alert(1)>` returned as inert text.

- [x] **T12 — Parse and clean a gallery list**
  Covers: RF-6, RF-18, RF-19, RF-20, RF-21, RF-22
  - `src/transform/collection.ts`: body without a `data` array ⇒ malformed-data; `[]` ⇒ no-artworks;
    discard records without id; none left ⇒ no-artworks; keep the first of duplicate ids; normalize.
  Done when: `collection.test.ts` passes, including "12 valid ⇒ 12 shown" and the edge cases of the spec.

- [x] **T13 — Categories, search and category filter**
  Covers: RF-27, RF-38, RF-53, RF-54
  - `collection.ts`: `getCategories()` ("Unknown type" only when present), search + category filter over
    any list, category kept or reset to "All".
  Done when: `collection.test.ts` passes with tests named `RF-27:`, `RF-38:`, `RF-53:`, `RF-54:`.

- [x] **T14 — Gallery messages and Retry visibility**
  Covers: RF-32, RF-33, RF-34, RF-35, RF-36, RF-37, RF-43, RF-44, RF-58 (text)
  - `src/transform/messages.ts`: exhaustive `switch` over `Failure["kind"]`; "fallback unavailable" text.
  Done when: `messages.test.ts` proves the 9 messages match the spec table verbatim, are distinct, all
  say "local selection", only offline mentions the connection, 5xx and unexpected include the status,
  and the Retry set is exactly the 5 listed types.

- [x] **T15 — Detail messages**
  Covers: RF-72 (texts)
  - `messages.ts`: 8 detail messages (no "no-artworks").
  Done when: `messages.test.ts` proves the 8 detail messages match the spec table verbatim.

## Phase 2 — Data access (injected dependencies, no DOM)

- [x] **T16 — Request attempt: offline check, status, network rejection**
  Covers: RF-7, RF-8, RF-9, RF-10, RF-16 (rejection), RF-11–RF-14 (wiring)
  - `src/data/request.ts` with `{ fetch, isOnline, timeoutMs }` injected; returns `Result`.
  Done when: `request.test.ts` proves offline ⇒ `fetch` never called; rejection ⇒ unreachable;
  403 with an unreadable body ⇒ access-denied and the body is never read.

- [x] **T17 — Request attempt: timeout and body reading**
  Covers: RF-15, RF-16 (body dropped, Q3), RF-17
  - `AbortController` + `setTimeout` + `timedOut` flag (D8); `text()` + `JSON.parse` only for 2xx (D11).
  Done when: with fake timers, 7 999 ms stays pending and 8 000 ms ⇒ timeout; a 2xx whose body stalls past
  8 s ⇒ timeout (the limit covers the whole attempt); 2xx whose `text()` rejects ⇒ unreachable; 2xx invalid
  JSON ⇒ malformed-data.

- [x] **T18 — Gallery request with automatic 5xx retry**
  Covers: RF-1–RF-4 (request URL), RF-17, RF-18, RF-39, RF-40, RF-42, RF-45
  - `src/data/cma.ts` `gallery()`: attempt → list parser; one immediate retry only for server-error (D10).
  Done when: `cma.test.ts` proves 5xx then ok ⇒ ok (2 calls); 5xx then timeout ⇒ timeout; 429 ⇒ 1 call.

- [x] **T19 — Detail request**
  Covers: RF-41, RF-70
  - `cma.ts` `detail(id)`: one attempt, single-record parser.
  Done when: `cma.test.ts` proves detail 5xx ⇒ 1 call and an unreadable detail body ⇒ malformed-data.

- [x] **T20 — Local fallback loader**
  Covers: RF-31 (data), RF-58 (cannot be loaded / read / empty), RF-65 (fallback carries detail)
  - `src/data/fallback.ts`: plain `fetch` of `fallback/artworks.json` (D12), validate, normalize with detail.
  Done when: `fallback.test.ts` proves network error, non-2xx, invalid JSON and empty list ⇒ unavailable,
  and a valid fixture ⇒ artworks with `detail` filled.

## Phase 3 — State and view models

- [x] **T21 — Gallery reducer: initial load**
  Covers: RF-30, RF-31
  - `src/state/gallery-state.ts`: `loading` → `live` | `fallback(failure)` | `unavailable(failure)`.
  Done when: `gallery-state.test.ts` passes for the three outcomes of the initial load.

- [x] **T22 — Gallery reducer: Retry from the fallback state**
  Covers: RF-47, RF-48, RF-49, RF-50, RF-51, RF-52, RF-53, RF-54, RF-56, RF-57
  Done when: tests prove the fallback stays visible with `retrying: true`; success ⇒ live, no message,
  search kept, category kept or "All"; failure ⇒ new failure and the matching Retry visibility.

- [x] **T23 — Gallery reducer: Retry from the unavailable state**
  Covers: RF-59, RF-60, RF-63, RF-64
  Done when: tests prove the message stays during retry; fallback loads ⇒ fallback with the live failure
  message; fallback fails again ⇒ unavailable with Retry.

- [x] **T24 — Detail reducer**
  Covers: RF-55, RF-67, RF-68, RF-69, RF-71
  - Detail opens with the card data, `loading` → `loaded` | `failed`; request token discards stale responses.
  Done when: tests prove the detail keeps card data on failure, stale responses are ignored, and a
  successful Retry does not change an open detail.

- [x] **T25 — Store**
  Covers: —
  - `src/state/store.ts`: `subscribe` / `dispatch` / `getState` over the reducer.
  Done when: `store.test.ts` proves subscribers are called once per dispatch with the new state.

- [x] **T26 — View models: cards and status bar**
  Covers: RF-26, RF-28, RF-29, RF-30, RF-38, RF-43, RF-44, RF-48, RF-49, RF-58, RF-59, RF-90
  - `src/transform/view.ts`: card view (image or placeholder, same alt), gallery view ("Loading…",
    "No works found" when the search or category leaves no artwork), status view (message, Retry visible /
    disabled / "Retrying…").
  - "No works found" is an empty result, not a failure (RF-90): it never shows Retry and does not replace
    a gallery failure message.
  - In the unavailable state, the status view shows FALLBACK_UNAVAILABLE_MESSAGE and always shows Retry (RF-59),
    regardless of the stored failure; do not use showsRetry there.
  Done when: `view.test.ts` passes with tests named after each covered RF, including an RF-59 test proving that
  the unavailable state shows FALLBACK_UNAVAILABLE_MESSAGE and Retry even when the stored failure hides Retry
  (e.g. access-denied), and an RF-90 test proving that "No works found" appears when the filter leaves no
  artwork while the status message and Retry stay unchanged.

- [x] **T27 — View model: detail**
  Covers: RF-68, RF-69, RF-72, RF-91, RF-92
  Done when: `view.test.ts` proves "Loading details…" while loading, full details when loaded, and the
  detail message below the card data when failed.

## Phase 4 — Orchestration

- [x] **T28 — Controller: initial load**
  Covers: RF-31, RF-39
  - `src/app/controller.ts` with fake data deps: gallery → live, or fallback → fallback / unavailable.
  Done when: `controller.test.ts` proves an initial failure shows the fallback with its message and a
  fallback failure leads to unavailable.

- [x] **T29 — Controller: Retry flows**
  Covers: RF-40, RF-46, RF-61, RF-62
  Done when: tests prove Retry calls the live source through `gallery()`, and Retry from unavailable calls
  the live source first, then the fallback.

- [x] **T30 — Controller: detail flow**
  Covers: RF-65, RF-66, RF-67
  - `openDetail(artwork)` and `closeDetail()` (dispatches `detail-closed`), so `main.ts` talks only to the
    controller and never dispatches directly.
  Done when: tests prove a detail in fallback mode makes no request and uses fallback data, and a detail
  in live mode makes exactly one request.

## Phase 5 — Local fallback content

- [x] **T31 — JPEG header parser**
  Covers: supports RF-79
  - `tools/fallback/jpeg.ts`: pure function, bytes → `{ width, height }` or error.
  Done when: `jpeg.test.ts` reads baseline and progressive frames and rejects a non-JPEG.

- [x] **T32 — Fallback selection logic**
  Covers: RF-73, RF-74, RF-75, RF-76, RF-77, RF-81 (selection)
  - `tools/fallback/select.ts`: fetch the query of plan §6.3; filter (CC0, `"female"`, real type, five detail
    fields); pick 24 in two passes; abort if fewer than 24 qualify. Script `fallback:select` in `package.json`.
  Done when: `npm test` typechecks the tool and a dry run prints 24 selected ids across ≥ 3 types.

- [x] **T33 — Fallback download and JSON output**
  Covers: RF-78, RF-79/RF-80 (report)
  - Download each image unchanged to `public/fallback/images/<id>.jpg`, never overwriting; write
    `public/fallback/artworks.json` (plan §3.4); print the images that exceed a limit.
  Done when: `npm run fallback:select` creates 24 images and the JSON; running it again changes no image.

- [x] **T34 — [MANUAL] Resize the oversized fallback images**
  Covers: RF-79, RF-80
  - For each image in the T33 report: resize to 843 px wide if wider, export as JPEG ≤ 150 KB to the same path (plan §6.3 Step B).
  Done when: every image listed in the T33 report is at most 843 px wide and at most 150 KB (153,600 bytes).

- [x] **T35 — Fallback content tests**
  Covers: RF-73, RF-74, RF-75, RF-76, RF-77, RF-78, RF-79, RF-80, RF-81
  - `tests/fallback-content.test.ts` over the committed JSON and images; failures name the offending file.
  Done when: `fallback-content.test.ts` passes completely and `npm test` is green.

## Phase 6 — Interface

- [x] **T36 — Page text and metadata**
  Covers: RF-82, RF-83, RF-84, RF-85, RF-86, RF-87, RF-88, RF-89
  - `public/index.html`: tab title, meta description, Open Graph title and description, heading,
    subheading and long description name the CMA and women artists; no AIC text remains.
  Done when: searching `public/` for "Art Institute of Chicago" and "artic" returns nothing.

- [x] **T37 — Retry button markup and status styles**
  Covers: RF-43 (markup), accessibility NFR
  - Static `<button id="retry-btn" type="button" hidden>` next to `#status` (D14); CSS only for the message
    and the Retry button, AA-contrast colors (spec "Out of scope": no other visual changes).
  Done when: the button exists in `index.html` and the page looks unchanged while it is hidden.
  - Follow-up fix (2026-12-17): on desktop the failure message wrapped to ~4 lines in a narrow column.
    `.status-wrapper` `max-width` 28rem → 40rem; `#status` font size `clamp(--text-base, 3vw, --text-xl)` →
    `clamp(--text-base, 1.5vw, --text-lg)`, so it reads as a notice, not a heading. Color (AA), mobile size
    (1rem) and the Retry button are unchanged.

- [x] **T38 — DOM handles and gallery renderer**
  Covers: RF-26, RF-28, RF-29, RF-30 (applied to the DOM), Security NFR
  - `src/ui/dom.ts` (every handle exists in `index.html`), `src/ui/render-gallery.ts` using card view models,
    `textContent` and attributes only, images through `image-loader.ts`.
  Done when: `npm test` and `npm run build` pass.

- [x] **T39 — Status and filter renderers**
  Covers: RF-38, RF-43, RF-44, RF-48, RF-49 (applied to the DOM)
  - `src/ui/render-status.ts` (message, Retry visible / disabled / label), `src/ui/render-filters.ts`
    (category buttons, search input dispatching to the store).
  Done when: `npm test` and `npm run build` pass.

- [x] **T40 — Detail renderer**
  Covers: RF-67, RF-68, RF-69, RF-71, RF-72 (applied to the DOM), RF-91, RF-92
  - `src/ui/render-detail.ts`: modal with card data, "Loading details…", details or detail message;
    keyboard behavior of the modal unchanged.
  Done when: `npm test` and `npm run build` pass.

- [x] **T41 — Wire `main.ts` and remove the old data code**
  Covers: RF-5, RF-46 (button wiring), plan §6.4
  - `src/main.ts` builds real deps (`window.fetch`, `() => navigator.onLine`, `TIMEOUT_MS`), creates the store
    and controller, subscribes the renderers, wires Retry and the modal. All AIC code and `NetworkError` removed.
  - Call `renderGallery` only when the gallery view changes, not when the detail opens or closes, so images don't reload.
  - Call `renderFilters` only when the categories or the selected category change, because rebuilding the buttons drops keyboard focus.
  - Call `renderDetail` only when the detail view changes, because each call rebuilds the modal, closing the "More info" toggle and recreating the image.
  Done when: `npm run build` passes and `npx serve public` shows live CMA artworks; DevTools "Offline" +
  reload shows the fallback with the offline message and Retry.

- [x] **T42 — Static scans**
  Covers: RF-5, RF-89 (partial), Security NFR
  - `tests/config.test.ts`: no `artic.edu` in `src/` or `public/`.
  - `tests/security.test.ts`: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `DOMParser`,
    `createContextualFragment` in `src/`; an HTML payload passes through normalize and view as inert text.
  Done when: both test files pass.

## Phase 7 — Manual completion checks

- [x] **T43 — [MANUAL] Source attribution review**
  Covers: RF-82–RF-89
  Done when: tab title, meta and Open Graph tags, heading, subheading and long description were read in
  `public/index.html` and in the browser, and each names the CMA (and women artists where required).

- [x] **T44 — [MANUAL] Contrast and keyboard**
  Covers: accessibility NFRs
  Done when: AA contrast is confirmed for every message and the Retry button, by DevTools or by computed
  ratios; Retry is reached with Tab and activated with both Enter and Space.
  Verified: contrast by computed ratios (message 12.6:1, Retry 12.8:1, see T37); keyboard checked by hand (Tab, Enter, Space).

- [x] **T45 — [MANUAL] Demo of the nine gallery failure types**
  Covers: RF-31, RF-32, RF-43, RF-44 (completion criterion)
  Done when: each type was forced as in plan §7 and showed the fallback, its message and the expected
  presence or absence of Retry.
  Method: offline via DevTools Offline after loading the fallback; unreachable via request blocking; timeout
  via a custom 10 000 ms latency profile; malformed data and no artworks via Local Overrides of the API
  response; 403/429/503/404 via a Local Override of js/config.js pointing GALLERY_URL to
  httpbin.org/status/<code>, because Chrome's Local Overrides cannot change a response's status code.

- [x] **T46 — [MANUAL] Demo of "fallback unavailable"**
  Covers: RF-58, RF-59, RF-60
  Done when: with the API and `fallback/artworks.json` blocked, the message and Retry appear, and Retry keeps the message while in progress.

- [x] **T47 — [MANUAL] Demo of a successful Retry**
  Covers: RF-50, RF-51, RF-52, RF-53
  Done when: fallback produced by request blocking ⇒ type a search and pick a category ⇒ unblock ⇒ Retry
  shows live artworks with the same search text and category, and no message.
  Method: fallback produced with DevTools request blocking (failure type "source unreachable") instead of
  DevTools Offline, which prevents the page from loading under Live Server; same Retry flow.

- [x] **T48 — [MANUAL] Demo of a live artwork detail**
  Covers: RF-67, RF-68, RF-69
  Done when: with slow-network throttling, the detail opens with card data, shows "Loading details…", then the full details.
  - Note (2026-12-17): the museum's detail endpoint omits the `access-control-allow-origin` header for some
    records (seen on 146148, 101646, 160300, 135517, 113310; intermittent per record), so the browser
    rejects the response from any origin. The app then keeps the card data and shows the "could not be
    reached" detail message, as specified (RF-16, RF-71, RF-72). Use an artwork outside this list for the demo.

- [x] **T49 — [MANUAL] Netlify deploy preview**
  Covers: — (plan §7, D16)
  Done when: the branch's deploy preview builds (tests included) and loads with no 404 in the network panel.

## Phase 8 — Documentation and final validation

- [x] **T50 — Update README.md**
  Covers: completion criterion "README.md is corrected"
  - Name the Cleveland Museum of Art and the selection of works by women artists; remove or rewrite the
    IIIF 403 "Known issues" section. No full rewrite (spec "Out of scope").
  - The new "Known issues" section explains the CORS finding noted under T48: the museum omits the CORS
    header on some detail records; the app then shows the card data and the "could not be reached"
    message; a proxy would be the only fix and is out of scope.
  - `package.json`: `"name"` becomes a valid npm name such as `"digital-archive"`, and `"description"` names the
    Cleveland Museum of Art and women artists. The old values ("Digital archive from the Chicago Art Institute",
    "Online catalogue") showed up in the Netlify build log; `package.json` is outside the `src/` and `public/`
    scope of the T42 scan.
  Done when: README contains no AIC data-source or IIIF 403 text, names the CMA and women artists, and
  "Known issues" explains the detail CORS issue; `package.json` has a valid npm `"name"` and a `"description"`
  that names the CMA and women artists.

- [x] **T51 — Update AGENTS.md**
  Covers: completion criterion "AGENTS.md is updated", decisions Q1 and Q4 (plan §8)
  - Project description names the CMA; IIIF 403 note removed; `src/` → `public/js/`; "never edit `public/js/`";
    preview with `npx serve public`; `npm test` runs vitest; dependency rule: only dependencies the
    constitution does not allow require updating the active spec first.
  Done when: every point of plan §8 "AGENTS.md" is reflected and no reference to `script.ts`/`script.js` remains.

- [x] **T52 — Final validation, RF by RF**
  Covers: all of spec 001
  - Build a traceability table RF-1 … RF-92 + NFRs → test name(s) or `[MANUAL]` task, by grepping test names.
  - Run `npm test` and `npm run build`.
  Done when: every RF-1–RF-81, RF-90–RF-92 and the Security NFR has at least one passing test; RF-82–RF-89 and the other
  NFRs map to a checked `[MANUAL]` task; T43–T49 are checked; `npm test` and `npm run build` pass with no errors.
