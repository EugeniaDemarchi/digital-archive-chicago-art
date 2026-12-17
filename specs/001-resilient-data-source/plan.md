# Plan 001 — Resilient data source

**Status:** Approved.
**Spec:** [spec.md](spec.md) (approved) · **Constitution:** [docs/constitution.md](../../docs/constitution.md) v0.1.0

This plan describes *how* spec 001 will be built. It adds no behavior that the spec does not ask for.
Facts about the Cleveland Museum of Art (CMA) API below were checked against the live API on 2026-12-09.

---

## 1. Facts that shape the plan

| Fact (verified 2026-12-09) | Consequence |
|---|---|
| List endpoint `https://openaccess-api.clevelandart.org/api/artworks/` returns `{ info, data: [...] }`; detail endpoint `/api/artworks/{id}` returns `{ data: {...} }`. | Two parsers: list and single record. |
| Filters: `limit`, `has_image=1`, `female_artists=1`, `cc0=1`, `fields=...` (`fields` is not strictly honored: extra keys come back). | RF-2/3/4 map to query parameters; the parser ignores unknown keys. |
| The API responds with `access-control-allow-origin: *`. | The browser can call it directly; no proxy at runtime. |
| The image CDN (`openaccess-cdn.clevelandart.org`) sends **no** CORS header. | Images display fine in `<img>`, and Node can download them for the fallback. A browser canvas could not resize them without a proxy (one reason that approach was dropped, §6.3). |
| `images.web` is a JPEG ~325–1263 px wide (median 786), ~40–725 KB; `width`/`height`/`filesize` are JSON **strings**. | Many web images exceed RF-79/RF-80 and must be resized for the fallback. |
| Query `female_artists=1&cc0=1&has_image=1` → 284 works; 96 have type + description + technique + measurements + creation date + culture, across 16 types. Only **19** of those already have a web image ≤ 843 px and ≤ 150 KB. | Fallback selection is feasible (RF-73–75, RF-81). Selection prefers those 19, so about 5 images need a one-off manual resize (§6.3). |
| `creators` is an array of `{ description, role, ... }`, e.g. `"Anne Vallayer-Coster (French, 1744–1818)"`, role `artist` or `sculptor`. `culture` is `string[]`. | Artist = first creator with a usable name (D13); culture joined with ", ". |
| 22 of 284 descriptions contain inline HTML (`<em>…</em>`). | Tags are stripped and the result shown as plain text (Security NFR, decision Q2). |

---

## 2. Module structure

All TypeScript lives in `src/`. Modules under `src/data`, `src/transform` and `src/state` never touch
`document`, `window` or `navigator` (constitution principle 3); browser globals reach them only as
injected parameters, so every one of them runs under vitest in plain Node. Only `src/ui` and `src/main.ts`
touch the DOM.

```
src/
  main.ts                    entry point: builds real dependencies, wires store → render
  config.ts                  URLs, LIMIT=40, TIMEOUT_MS=8000, fallback paths, placeholder
  types.ts                   Artwork, ArtworkDetail, Failure, Result, raw CMA types (types only)

  data/                      I/O through injected deps — no DOM
    request.ts               one request attempt: offline check, 8 s timeout, status → outcome
    cma.ts                   gallery + detail requests, automatic retry for 5xx
    fallback.ts              loads and validates public/fallback/artworks.json

  transform/                 pure functions — no I/O, no DOM
    classify.ts              HTTP status → failure type
    normalize.ts             raw CMA record → Artwork / ArtworkDetail, defaults, plain text
    collection.ts            list validation, id filter, dedupe, categories, search/category filter
    messages.ts              failure → gallery/detail message, Retry visibility
    view.ts                  state → view models (card, status bar, retry button, detail);
                             filtersView (category buttons, null while no list is shown) and
                             sameView (structural equality, so main.ts re-renders a part only when its view changes)

  state/                     pure state machine
    gallery-state.ts         reducer: events → state (loading / live / fallback / unavailable)
    store.ts                 tiny subscribe/dispatch store (no library)

  app/
    controller.ts            orchestration: initial load, Retry flow, detail flow (deps injected, no DOM)

  ui/                        the only DOM code
    dom.ts                   DOM handles (each must exist in index.html)
    render-gallery.ts        cards, Loading…, placeholder, alt text
    render-status.ts         gallery message + Retry button
    render-filters.ts        category buttons, search input wiring
    render-detail.ts         modal: card data, Loading details…, details, detail message
    image-loader.ts          existing loadImageWithRetry, moved unchanged (out of scope to change)
    menu.ts                  existing mobile menu / scroll buttons, moved unchanged
```

### RF coverage by module

| Module | Requirements |
|---|---|
| `config.ts` | RF-1, RF-2, RF-3, RF-4, RF-5 (only CMA URLs exist in the code), RF-15 (the 8 s value) |
| `data/request.ts` | RF-7, RF-8, RF-9, RF-10, RF-15, RF-16 (including a 2xx body that cannot be read because the connection dropped, decision Q3) |
| `transform/classify.ts` | RF-11, RF-12, RF-13, RF-14 |
| `data/cma.ts` | RF-1–RF-4, RF-17, RF-18 (via `collection.ts`), RF-39, RF-40, RF-41, RF-42, RF-45, RF-70 |
| `transform/collection.ts` | RF-6, RF-18, RF-19, RF-20, RF-21, RF-22, RF-27, RF-38, RF-53, RF-54 |
| `transform/normalize.ts` | RF-23, RF-24, RF-25, RF-26 (no image URL → no `imageUrl`), RF-28, RF-29, RF-81 (detail fields), Security NFR (plain text) |
| `transform/messages.ts` | RF-32, RF-33, RF-34, RF-35, RF-36, RF-37, RF-43, RF-44, RF-58 (text), RF-72 (detail texts), both message tables |
| `data/fallback.ts` | RF-31, RF-58 (cannot be loaded / read / empty), RF-65 (fallback data carries detail) |
| `state/gallery-state.ts` | RF-30, RF-31, RF-47, RF-48, RF-49, RF-50, RF-51, RF-52, RF-55, RF-56, RF-57, RF-59, RF-60, RF-63, RF-64, RF-67, RF-68, RF-69, RF-71 |
| `app/controller.ts` | RF-39/RF-40 (Retry goes through the same gallery path), RF-46, RF-61, RF-62, RF-65, RF-66 |
| `transform/view.ts` | RF-26, RF-28, RF-29, RF-30, RF-38 (cards follow search and category), RF-43, RF-44, RF-48, RF-49, RF-58, RF-59, RF-68, RF-72, RF-90 ("No works found", never with Retry), RF-91, RF-92 (detail labels and order, fields without a value left out) (what is shown, as data) |
| `ui/*` | Applies view models to the DOM with `textContent` / attributes only (Security NFR); keyboard-reachable `<button>` for Retry (accessibility NFR); `render-detail.ts` copies the labelled detail fields from the view model as they are (RF-91, RF-92) |
| `public/index.html` | RF-82–RF-89 (static text and metadata) |
| `public/fallback/` | RF-73–RF-80 (content, produced by the selection script plus the manual resize in §6.3) |

---

## 3. Data model

### 3.1 Artwork (displayed values, defaults already applied)

```ts
type Artwork = {
  id: number;
  title: string;          // "Untitled" when missing / empty / whitespace      (RF-23)
  artist: string;         // first creator with a usable name, or "Unknown artist" (RF-24)
  type: string;           // CMA `type`, or "Unknown type"                      (RF-25, RF-27)
  imageUrl?: string;      // absent → placeholder                                (RF-26)
  altText: string;        // `${title} by ${artist}`, same for the placeholder  (RF-28, RF-29)
  detail?: ArtworkDetail; // always present for fallback works (RF-65, RF-81); filled for live works after the detail request
};

type ArtworkDetail = {
  artistFull?: string;    // full creator line, e.g. "Anne Vallayer-Coster (French, 1744–1818)"
  description?: string;   // tags stripped, basic entities decoded, plain text (Security NFR, Q2)
  technique?: string;
  dimensions?: string;    // CMA `measurements`
  creationDate?: string;  // CMA `creation_date`
  culture?: string;       // CMA `culture[]` joined with ", "
};
```

Optional fields use `?:` and are omitted, never set to `undefined` (`exactOptionalPropertyTypes`).
Defaults are applied once, in `normalize.ts`, so rendering never decides on fallbacks. Since
"Unknown type" is a real `type` value after normalization, RF-27 falls out of `getCategories()`.

Raw API data enters as `unknown` and is narrowed by hand-written type guards in `normalize.ts`
(no validation library). A record without a numeric `id` is discarded (RF-21).

### 3.2 Failure types

```ts
type Failure =
  | { kind: "offline" }
  | { kind: "unreachable" }
  | { kind: "access-denied" }                      // 403
  | { kind: "too-many-requests" }                  // 429
  | { kind: "server-error"; status: number }       // 500–599
  | { kind: "unexpected-response"; status: number }// any other non-2xx
  | { kind: "timeout" }
  | { kind: "no-artworks" }                        // gallery only
  | { kind: "malformed-data" };

type Result<T, F extends Failure = Failure> = { ok: true; value: T } | { ok: false; failure: F };
```

The status is carried only where a message needs it (RF-36, RF-37). Data functions return `Result`
instead of throwing, so the classification is exhaustive and checked by the compiler (`switch` over
`kind` with a `never` default). The optional parameter `F` narrows the failures a function can end in
(default: all nine), so the compiler rules out impossible ones: a detail request returns
`Result<ArtworkDetail, DetailFailure>`, never "no artworks" (RF-72). "Fallback unavailable" is a **state**, not a `Failure`: it records the
live failure that caused it so RF-63 can show the right message later.

### 3.3 Gallery state

```ts
type GalleryState =
  | { status: "loading" }                                                     // RF-30
  | { status: "live"; artworks: Artwork[] }
  | { status: "fallback"; artworks: Artwork[]; failure: Failure; retrying: boolean }
  | { status: "unavailable"; failure: Failure; retrying: boolean };          // RF-58–RF-64
// plus, alongside: search: string; category: string | "All"; detail: DetailState | null; detailRequest: number
type DetailFailure = Exclude<Failure, { kind: "no-artworks" }>;                // RF-72
type DetailState = { artwork: Artwork; phase: "loading" | "loaded" | { failed: DetailFailure } };
```

A detail failure is any failure type except "no artworks", which does not apply to a single artwork
(spec "Detail failure messages"); the compiler rejects it in a detail.

The open detail holds its own copy of the artwork, so replacing the gallery list on a successful
Retry does not touch it (RF-55). A request token discards stale detail responses if the visitor closes
or opens another artwork before the response arrives. The token lives in `AppState` next to the detail,
not inside `DetailState`, so it is never reset when a detail is closed: a response for an earlier opening
stays stale even if the same artwork is opened again.

### 3.4 Local fallback format — `public/fallback/artworks.json`

The fallback is a **snapshot of raw CMA records** (same field names and types as the API), so the
same `normalize.ts` code reads live and fallback data, and the fallback tests can check the source's
own classification fields (RF-76, RF-77).

```jsonc
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-10",
  "query": "female_artists=1&cc0=1&has_image=1&limit=1000",
  "artworks": [
    {
      "id": 146148,
      "accession_number": "1971.47",
      "title": "Basket of Plums",
      "type": "Painting",
      "technique": "oil on canvas",
      "creators": [{ "description": "Anne Vallayer-Coster (French, 1744–1818)", "role": "artist" }],
      "culture": ["France"],
      "creation_date": "1769",
      "measurements": "Unframed: 38 x 46.2 cm (14 15/16 x 18 3/16 in.)",
      "description": "…",
      "share_license_status": "CC0",
      "artists_tags": ["female"],
      "images": { "web": { "url": "fallback/images/146148.jpg" } },
      "source_image_url": "https://openaccess-cdn.clevelandart.org/1971.47/1971.47_web.jpg"
    }
  ]
}
```

- Images live in `public/fallback/images/<id>.jpg`, referenced by a path relative to the site (RF-78).
- Target: 24 works, chosen preferring images that already fit the limits and spread across types
  (≥ 3 types guaranteed, RF-74). Worst-case size: 24 × 150 KB ≈ 3.6 MB in the repo.
- Each record keeps exactly the fields shown above, with each creator reduced to `description` and
  `role`. A field the source record lacks is left out; any other key the API sends is dropped.
- The JSON stores no image width, height or file size. Those change when an image is resized by hand,
  so the tests read them from the files themselves.
- `source_image_url` keeps the source of each image so it can be traced or downloaded again.
  `normalize.ts` ignores it.

---

## 4. Technical decisions

Each decision states the alternative that was discarded and why.

| # | Decision | Discarded alternative | Why |
|---|---|---|---|
| D1 | Native ES modules, compiled 1:1 by `tsc`, no bundler (§6.1). | A bundler (esbuild/Vite build). | Constitution allows only `typescript` and `vitest`. The site has ~15 small modules, so the extra requests are negligible over HTTP/2. |
| D2 | Relative imports written **with `.ts`** (`import { x } from "./classify.ts"`) plus `rewriteRelativeImportExtensions`, so `tsc` emits `.js` specifiers. | Writing `.js` in imports of `.ts` files. | One spelling works for all three consumers: `tsc` (rewrites to `.js` for the browser), vitest (resolves `.ts`) and Node type stripping for the tool scripts (needs real `.ts` paths). `module: "nodenext"` + `"type": "module"` makes a missing extension a **compile error** instead of a 404 in the browser. |
| D3 | `erasableSyntaxOnly: true`. | Allow enums and parameter properties. | Node runs the tool scripts by stripping types, which fails on non-erasable syntax. String-literal unions already cover our needs. |
| D4 | Site files move to `public/`, the publish directory (§6.2). | Keep publishing the repo root `.`. | Netlify installs `node_modules/` in the repo root during a build, and publishing `.` would also ship `src/`, `tests/`, `specs/` and `node_modules/`. Netlify has no "exclude" for the publish dir. |
| D5 | Data functions return `Result<T>`; no exceptions cross module boundaries. | Throwing typed `Error` subclasses (current `NetworkError`). | An exhaustive `switch` over `Failure["kind"]` makes the nine types, and their messages and Retry rules, compiler-checked. |
| D6 | Pure reducer + tiny store, with renderers that read state. | Imperative DOM updates inside fetch callbacks (current code). | RF-47–RF-64 are state transitions. As a reducer they are unit-testable without a DOM. |
| D7 | Renderers consume **view models** from `transform/view.ts`. Tests assert on view models; renderers only copy fields to the DOM. | Testing the DOM with jsdom or happy-dom. | Both are extra dev dependencies the constitution forbids. View models keep "what is shown" testable in Node. |
| D8 | Timeout via `AbortController` + `setTimeout(8000)` and a local `timedOut` flag (§6.4). | `AbortSignal.timeout(8000)`. | vitest fake timers do not control `AbortSignal.timeout`, so RF-15 could not be tested deterministically. The flag also makes "our timeout" vs "any other abort/error" unambiguous. |
| D9 | Offline = `isOnline()` returns `false`, injected from `navigator.onLine` (§6.4). | Probing a URL, or listening to `online`/`offline` events. | RF-7 says "the device reports". `onLine === false` is reliable, while `true` only means "maybe", and that case correctly falls through to unreachable or timeout. Reacting to events is out of scope. |
| D10 | Automatic 5xx retry is immediate, with no delay. | Backoff before the retry. | The NFR caps the wait at 16 s (2 × 8 s). Any delay would break it. |
| D11 | The response body is read with `response.text()` + `JSON.parse` only for 2xx. If `text()` rejects (the connection dropped while reading the body), the result is "source unreachable". If `JSON.parse` fails, it is "malformed data". | `response.json()`, which reports both cases as one rejection. | Separates "invalid JSON" (RF-17) from a dropped connection (decision Q3: the cause is the connection, so Retry makes sense), and never touches the body for non-2xx (RF-10). |
| D12 | Fallback loading uses plain `fetch` with no classification. Any failure is "fallback unavailable". | Reusing `request.ts` and the nine failure types. | RF-58 treats "cannot be loaded / read / empty" as one state. The fallback is same-origin. |
| D13 | Artist on card, search and alt text = `description` up to ` (` of the first creator that has a usable name (non-blank after the cut); "Unknown artist" only if no creator has one. The detail shows the full line of that same creator. (Confirmed, Q5; "first usable creator" decided 2026-12-10.) | Showing the full line everywhere. | `"Basket of Plums by Anne Vallayer-Coster"` reads correctly as alt text (RF-28). Nationality and dates belong in the detail. |
| D14 | Retry button is static in `index.html` (`<button id="retry-btn" hidden>`) next to `#status`. | Creating it dynamically. | AGENTS.md: handles queried at load must exist in `index.html`. A native `<button>` is keyboard-reachable for free. |
| D15 | Fallback images are downloaded unchanged by a Node script. The few that exceed the limits are resized once by hand in an image editor, and tests enforce the limits (§6.3). | Automated resizing (see §6.3). | No image library is allowed, and the resize happens once for about 5 files. A manual step verified by tests is simpler than any tool written for it. |
| D16 | `npm test` = `tsc --noEmit` (src + tests + tools) then `vitest run`. Netlify runs `npm test && npm run build`. | Typecheck only during build. Tests not run on deploy. | vitest does not typecheck. Running tests in the deploy command makes "tests as a gate" (principle 4) automatic. |
| D17 | Node APIs used by tests and tools are typed by a small local declaration file `types/node-min.d.ts`, covering only the members used. | Adding `@types/node`. | `@types/node` is a third dev dependency, which the constitution does not allow. The browser build does not include this file. |
| D18 | At startup, `loadFallback()` starts in parallel with the first `gallery()` and its result is kept in memory; the initial load uses it if the live request fails (§5). Retry from `unavailable` still calls `loadFallback()` again (RF-62). | Loading the fallback only after the live request fails. | If the device goes offline, a fallback requested after the failure would fail too, and the visitor would see "unavailable" instead of the fallback with the offline message (RF-31, RF-32). |
| D19 | `retry()` in the controller ignores the call while a retry is running, or when the gallery is not in `fallback` or `unavailable`. RF-48 is enforced in the controller as well as in the UI (defense in depth). | Relying only on the disabled "Retry" button. | A second call that slips past the UI (a double activation before the button re-renders, or a future caller other than the button) would start a second `gallery()` and could dispatch results out of order. The guard keeps one Retry at a time whatever the caller does. |
| D20 | The gallery URL has no `fields=` parameter: `limit=40&female_artists=1&has_image=1` only. (Confirmed 2026-12-10.) | Limiting the response with `fields=...` to the keys the site uses. | The API does not strictly honor `fields` (extra keys come back, §1), and the parser ignores unknown keys, so it would not change behavior. Limiting fields remains a possible future performance improvement. |
| D21 | "Loading…" and "No works found" are rendered inside `#gallery` as a `<p class="gallery-message">`, not in `#status`. The `.gallery-message` CSS rule copies the `#status` look and spans the full grid row (`grid-column: 1 / -1`). (Confirmed 2026-12-16.) | Writing them into `#status`. | RF-30 places "Loading…" in the gallery, and the gallery view can show "No works found" together with a failure message, which `#status` holds (T39). The rule keeps the messages' place and style; the only visible difference is that "No works found" no longer shows the `not-found` icon, which is tied to `#status`. |
| D22 | `renderGallery(view, onOpen)` calls `onOpen(id)` with the clicked card's artwork id; the wiring in `main.ts` looks up the artwork and calls `controller.openDetail(artwork)` (T41). (Confirmed 2026-12-16.) | Passing the full `Artwork` to the renderer. | A card view model carries only the `id`, and renderers only copy view-model fields (D7). |
| D23 | Search and category reach the store as two events, `{ type: "search-changed"; search }` and `{ type: "category-selected"; category }`, dispatched by `render-filters.ts`. Each only sets its field in `AppState`; `galleryView` applies the filter (RF-38). (Confirmed 2026-12-16.) | Keeping the search text and category as local state in the filters renderer. | `AppState` already holds `search` and `category` (§3.3), but no event changed them. With events, the filters go through the same reducer as everything else and stay testable without a DOM (D6). |
| D24 | `#status` shows only the message; `render-status.ts` sets no CSS class on it, so no status icon is shown. (Confirmed 2026-12-16.) | Adding an `icon` to `StatusView` (connection for offline, unreachable and timeout; error otherwise), or always showing the error icon. | The status view model has no failure type, and renderers only copy view-model fields (D7). A visible change versus the old page, where a class chose a bug or wifi icon. |
| D25 | The detail keeps the old "More info" toggle: every field except "Description" is shown at once, in the RF-91 order; "Description" sits in the hidden `.longDesc` paragraph that `#more-info-btn` toggles ("More info +" / "More info -"). The button appears only when there is a Description (RF-92). The split is the pure function `detailSections` in `view.ts`. (Confirmed 2026-12-16.) | Showing all six fields and hiding `#more-info-btn`. | Keeps the old look and interaction of the modal. As a view-model function, the split is tested without a DOM (D7). |
| D26 | The detail shows the card's artist name (`artist-title` class) under the type, whatever the detail phase. Once details load, the name also appears in the "Artist" field, with nationality and dates. (Confirmed 2026-12-16.) | Showing the artist only through the "Artist" field. | RF-67 and RF-71 require the card data in the detail while details load and after a failure, when there is no "Artist" field yet. |
| D27 | The detail field paragraphs use the class `.detail-field`, added to the two existing selector lists in `style.css` that set the old field classes' line height and font size. No new CSS rule. (Confirmed 2026-12-16.) | One class per field, as the old modal had (`.medium`, `.dimensions`, `.artist`, …). | The fields come from one labelled list (RF-91), and the shared class keeps their old look. |

---

## 5. Request lifecycle (gallery)

```
attempt():
  if !isOnline()                → offline                (RF-7, RF-8: no fetch)
  start 8 s timer (D8)
  fetch(url, { signal })
    rejects & timedOut          → timeout                (RF-15)
    rejects otherwise           → unreachable            (RF-16)
    resolves                    → status decides (RF-9)
      403 → access-denied · 429 → too-many-requests · 5xx → server-error(status)
      other non-2xx → unexpected-response(status)        (RF-11–RF-14, body never read: RF-10)
      2xx → text() still pending at 8 s → timeout        (RF-15: the limit covers the body)
          → text() rejects → unreachable                 (connection dropped mid-body, Q3)
          → JSON.parse fails → malformed-data            (RF-17)
          → no `data` array → malformed-data             (RF-18)
          → empty array → no-artworks                    (RF-19)
          → no record with id → no-artworks              (RF-20, RF-21)
          → dedupe by id (RF-22) → normalize → ok (1–40 works shown as-is, RF-6)
  the timer is cleared only when the attempt ends        (RF-15: 8 s for the whole attempt)

gallery():  r = attempt(); if r is server-error → r = attempt()   (RF-39, RF-40, RF-42, RF-45)
detail(id): attempt() once, single-record parser                   (RF-41, RF-70)
```

Initial load: `loading` → start `gallery()` and `loadFallback()` together; the fallback result is kept in
memory (D18). `gallery()` ok ⇒ `live`; failure ⇒ wait for the kept fallback result → ok ⇒ `fallback(failure)`,
else ⇒ `unavailable(failure)`.
Retry from `fallback`: keep the artworks with `retrying: true` (RF-47–RF-49) → `gallery()` → ok ⇒ `live`.
Search is kept, and the category is kept or reset to "All" (RF-50–RF-54). Failure ⇒ new failure (RF-56, RF-57).
Retry from `unavailable`: keep the message (RF-60) → `gallery()` (RF-61) → ok ⇒ `live`; failure ⇒
`loadFallback()` again (RF-62), not the kept result, which already failed → `fallback(new failure)` (RF-63)
or `unavailable` (RF-64).

---

## 6. The four questions

### 6.1 Compiling and loading several modules without a bundler

- Sources in `src/`; `tsconfig.build.json` (extends the base) compiles **only** `src/` with
  `rootDir: "src"`, `outDir: "public/js"`. Each `src/x/y.ts` becomes `public/js/x/y.js`, still 1:1.
- Base `tsconfig.json`: `module: "nodenext"`, `moduleResolution: "nodenext"`, `target: "ES2022"`,
  `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `rewriteRelativeImportExtensions: true`,
  `erasableSyntaxOnly: true`, plus every strict option already in place (`noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `noEmitOnError`). It covers `src`, `tests`,
  `tools` and `types` with `noEmit`, for type-checking only.
- `package.json` gets `"type": "module"`, so `nodenext` treats every file as ESM and requires
  explicit extensions (D2).
- `public/index.html` loads one entry: `<script type="module" src="js/main.js"></script>`. The browser
  fetches the import graph natively. Declarations are not emitted. Source maps are kept for debugging.
- Local preview: `npm run build` then `npx serve public` (`file://` blocks ES modules, as today).
- First task of implementation: a smoke check that the emitted import specifiers end in `.js` and the
  page loads with no 404 in the browser network panel.

### 6.2 Publishing on Netlify

- `public/` holds everything served: `index.html`, `style.css`, `site.webmanifest`, `favicon.ico`,
  `assets/`, `fallback/`, and `js/` (generated). Relative paths inside `index.html` do not change.
- `public/js/` is **git-ignored**. `script.js`, `script.ts` and the old `.d.ts`/`.map` files are
  removed from the repo (`git rm`). From then on, the only built output is created by the build.
- `netlify.toml`:
  ```toml
  [build]
    command = "npm test && npm run build"
    publish = "public"
  [build.environment]
    NODE_VERSION = "26"
  ```
  Netlify runs `npm install` from `package-lock.json` before the command, and devDependencies are
  installed by default. A failing test or type error stops the deploy, and the live site keeps the
  previous version.
- `"engines": { "node": ">=26" }` in `package.json`, the same major version as local development
  (v26.15.0) and Netlify. Node 26 runs `.ts` tool scripts by stripping types, with no flag (§6.3).
- AGENTS.md then describes `src/` → `public/js/` instead of `script.ts` → `script.js` (decision Q4,
  last task).

### 6.3 Generating the local fallback without new dependencies

Three author-time steps, run once. Their output (`artworks.json` and the images) is committed, and
the site never runs them.

**Step A — select and download (`npm run fallback:select` → `node tools/fallback/select.ts`).**
Node 26 runs the `.ts` file directly by stripping types. The script:
1. Fetches `?female_artists=1&cc0=1&has_image=1&limit=1000` with Node's built-in `fetch`.
2. Keeps records with `share_license_status === "CC0"`, `artists_tags` including `"female"`, a real
   `type`, non-empty description, technique, measurements, creation date and culture, and an
   `images.web.url` to download (RF-75–RF-78, RF-81).
3. Picks 24 works (RF-73) in two passes:
   - **First pass:** records whose web image already fits (`images.web.width` ≤ 843 and
     `images.web.filesize` ≤ 150 KB), spread across types. 19 such records exist today. If these
     cover fewer than 3 types, it leaves one slot free for each missing type.
   - **Second pass:** only if the first gives fewer than 24 works or fewer than 3 types (RF-74), it
     fills the gap from the rest, choosing types that are not yet represented first, then the
     smallest images (smallest file size, then smallest width).

   It aborts with a clear error if fewer than 24 records qualify in total, or if they cover fewer
   than 3 types.
4. Downloads each `images.web.url` with `fetch`, unchanged, to `public/fallback/images/<id>.jpg`.
   It **never overwrites** an existing file, so running it again cannot undo a manual resize.
   If any download fails, it reports each failure, exits with an error and does not write the JSON,
   so the JSON never points at a missing image. Running it again retries only the missing images.
5. Writes `public/fallback/artworks.json` (§3.4).
6. Prints a report of the images that still exceed a limit, with their width and size. It reads
   both from the downloaded file, using the same pure JPEG-header function the tests use
   (`tools/fallback/jpeg.ts`).

**Step B — manual resize (once, by hand).** For each image listed in the Step A report:
1. Open `public/fallback/images/<id>.jpg` in any image editor.
2. If it is wider than 843 px, resize it to a width of 843 px, keeping the aspect ratio.
3. Export it as JPEG to the same path. Lower the quality until the file is ≤ 150 KB (153,600 bytes).
4. Run `npm test`. `fallback-content.test.ts` fails, naming the file, until every image meets both
   limits.

The report from Step A is not committed. The tests are the record that the limits are met.

**Step C — verify.** `npm test` checks the committed files (§7). Every image exists, its JPEG frame
header (parsed in a pure function, no library) says width ≤ 843, and its size is ≤ 150 KB.

Discarded alternatives:
- **Only images that already fit:** 19 < 24 (§1). They are preferred, but they are not enough.
- **Browser canvas behind a local Node proxy:** works without dependencies, but it is a server, a
  tool page and a build for about 5 images resized once.
- **Pure-TS JPEG decoder/encoder:** large, risky code for a one-off task.
- **OS tools (PowerShell System.Drawing, macOS `sips`, ImageMagick):** not portable, or an
  undeclared external dependency.
- **Third-party resizing services:** an outside service in the pipeline, with unclear licensing.

### 6.4 Detecting "offline" and the 8-second timeout in the browser

`request.ts` receives `{ fetch, isOnline, timeoutMs }`. `main.ts` passes `window.fetch.bind(window)`,
`() => navigator.onLine` and `8000`. Tests pass fakes. `fetch` is bound because browsers throw
"Illegal invocation" when it is called unbound, as `deps.fetch(...)` would call it.

- **Offline (RF-7, RF-8):** checked **before each attempt**, including the automatic retry and every
  Retry click. If `isOnline()` is `false`, the attempt returns `offline` and `fetch` is never called.
  Only `false` is trusted. A device that reports `true` without real connectivity ends up as
  `unreachable` or `timeout`, which matches the spec's edge case "loses the connection during a request".
- **Timeout (RF-15):** an `AbortController` per attempt. `setTimeout(timeoutMs)` sets `timedOut = true`
  and calls `abort()`. The limit covers the **whole attempt**: the status and headers, and for a 2xx the
  whole body. The timer is cleared only when the attempt ends, so a body that stalls after the headers
  arrived also ends as `timeout`, and each attempt waits at most 8 s (NFR "Waiting time": 16 s in total
  with the automatic retry). Reading the body also stops at the abort, even if the body does not
  observe the signal.
- **Unreachable (RF-16):** `fetch` rejects (DNS failure, connection refused, connection dropped, CORS
  failure) while `timedOut` is `false`.
- A rejection after our abort, of `fetch` or of the body read, is always `timeout`, even though the browser
  reports it as `AbortError`.
  The flag, not the error name, decides (D8).

---

## 7. Test strategy (vitest)

Setup: `vitest` is the only new dev dependency. The constitution allows it, so the spec needs no
update (decision Q1). Node environment, no jsdom. Tests in `tests/`, named after the module they cover. Every test name starts
with the RF it proves (e.g. `"RF-15: abandons the attempt after 8 s"`), so coverage of "every RF"
can be checked with a grep.

### Automated

| Test file | What it proves | RFs |
|---|---|---|
| `config.test.ts` | Gallery URL has `limit=40`, `female_artists=1`, `has_image=1`, CMA host. No `artic.edu` anywhere in `src/` or `public/` (static scan). | RF-1–RF-5, RF-89 (partial) |
| `request.test.ts` | Fake `fetch` + fake timers: offline ⇒ no call; 7 999 ms pending vs 8 000 ms timeout; rejection ⇒ unreachable; 2xx whose body read rejects ⇒ unreachable (Q3); 403 with garbage body ⇒ access-denied, body never read; 2xx invalid JSON ⇒ malformed. | RF-7–RF-10, RF-15–RF-17 |
| `classify.test.ts` | 403, 429, 500, 503, 599, 404, 301, 418 mapped correctly. | RF-11–RF-14 |
| `cma.test.ts` | 5xx then ok ⇒ ok (2 calls); 5xx then timeout ⇒ timeout (RF-42); 429 ⇒ 1 call; detail 5xx ⇒ 1 call; detail invalid shape ⇒ malformed. | RF-39–RF-42, RF-45, RF-70 |
| `collection.test.ts` | No `data` array ⇒ malformed; `[]` ⇒ no-artworks; all without id ⇒ no-artworks; 12 valid ⇒ 12 shown; duplicate ids keep first; categories include "Unknown type" only when needed; search + category over any list; category reset to "All". | RF-6, RF-18–RF-22, RF-27, RF-38, RF-53, RF-54 |
| `normalize.test.ts` | Missing / `""` / `"   "` title ⇒ "Untitled"; no creators ⇒ "Unknown artist"; no type ⇒ "Unknown type"; no image ⇒ no `imageUrl`; alt text with defaults; culture join; tags stripped as text. | RF-23–RF-26, RF-28, RF-29, RF-81 mapping |
| `messages.test.ts` | Each of the 9 gallery and 8 detail messages matches the spec tables verbatim; all 9 distinct; "local selection" in all 9; "offline" wording only in offline; status code in 5xx and unexpected; Retry set = exactly the 5 listed types. | RF-32–RF-37, RF-43, RF-44, RF-58, RF-72 |
| `gallery-state.test.ts` | Reducer transitions: loading view; fallback stays during retry; retrying ⇒ disabled + "Retrying…"; success ⇒ live, message removed, search kept; failure ⇒ new message and Retry visibility; unavailable keeps message while retrying; open detail unchanged by Retry success; detail loading ⇒ loaded / failed keeps card data. | RF-30, RF-47–RF-57, RF-59, RF-60, RF-63, RF-64, RF-67–RF-69, RF-71 |
| `controller.test.ts` | With fake data deps: at startup `loadFallback()` starts before `gallery()` settles (D18); initial failure ⇒ the kept fallback shown with message; fallback load fails ⇒ unavailable; Retry calls live source; Retry from unavailable calls live, then fallback; detail in fallback mode makes **no** request; detail in live mode makes one. | RF-31, RF-46, RF-61, RF-62, RF-65, RF-66 |
| `view.test.ts` | Card view: placeholder + same alt when no image; gallery view: "Loading…", cards filtered by search and category, "No works found" when the filter leaves none (an empty result, not a failure: the status message and Retry are unchanged); status view: message, Retry visible / disabled / label, unavailable always with Retry; detail view: "Loading details…", then details (labelled in the RF-91 order, fields without a value left out) or message. | RF-26, RF-28–RF-30, RF-38, RF-43, RF-44, RF-48, RF-49, RF-58, RF-59, RF-68, RF-72, RF-90, RF-91, RF-92 |
| `fallback-content.test.ts` | Reads the committed `public/fallback/artworks.json` and images: ≥ 24 distinct ids; ≥ 3 real types; every type present; CC0; `"female"` tag; local image path; file exists; JPEG width ≤ 843 (header parse); size ≤ 150 KB; all five detail fields. A failure names the offending file, which guides the manual resize in §6.3 Step B. | RF-73–RF-81 |
| `jpeg.test.ts` | The JPEG-header parser reads width and height from baseline and progressive frames, and rejects a file that is not a JPEG. | Supports RF-79 |
| `security.test.ts` | (1) Static scan: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `DOMParser` or `createContextualFragment` in `src/`. (2) A title, artist or description of `<img src=x onerror=alert(1)>` passes through normalize and view as inert text. | Security NFR |

Fixtures: small hand-written raw CMA records in `tests/fixtures/`, including edge cases. Tests never
call the real API.

### Manual (completion criteria)

- RF-82–RF-89: read the tab title, meta and Open Graph tags, heading, subheading and long description
  in `public/index.html` and in the browser. Confirm no "Art Institute of Chicago" text remains
  (also covered by the static scan above).
- WCAG AA contrast of the messages and Retry button (by DevTools contrast checker or computed ratios). Keyboard: Tab to
  Retry, activate with Enter and Space.
- Browser demo of the 9 gallery failure types. A dev-only way to force each type is needed: DevTools
  "Offline" after the fallback has loaded, then Retry, for offline; DevTools request blocking for
  unreachable; a custom network profile with 10 000 ms latency for the timeout; DevTools Local Overrides
  of the API response returning an invalid body (malformed data) and `{"data":[]}` (no artworks); for
  403, 429, 503 and 404, a Local Override of `js/config.js` pointing `GALLERY_URL` to
  `httpbin.org/status/<code>`, because Chrome's Local Overrides cannot change a response's status code.
  No test hooks ship in the production code.
- "Fallback unavailable": block `fallback/artworks.json` plus the API in DevTools, then Retry.
- Successful Retry keeping search text and category: fallback produced by request blocking ⇒ type a
  search, pick a category ⇒ unblock ⇒ Retry.
- Live detail shows "Loading details…", then the full details (slow network throttling).
- `npm run build` with no errors. A Netlify deploy preview loads with no 404s.

---

## 8. Changes outside `src/`

- `index.html`, `style.css`, `site.webmanifest`, `favicon.ico` and `assets/` move to `public/`.
  `index.html` gets the RF-82–RF-89 text, `#retry-btn`, and the new script path. The CSS only adds
  styles for the message and the Retry button (spec "Out of scope": no other visual changes).
- `package.json`: `"type": "module"`, `"engines": { "node": ">=26" }`, scripts `build`, `watch`,
  `test`, `fallback:select`, and dev dependency `vitest`.
- `tsconfig.json` (base, noEmit, covers src + tests + tools) + `tsconfig.build.json` (src → public/js).
- `.gitignore`: `public/js/`.
- `netlify.toml` as in §6.2 (`NODE_VERSION = "26"`).
- README.md corrections required by the completion criteria (CMA, women artists, removal of the IIIF
  403 notes).
- AGENTS.md, as the **last task** of this change (decision Q4):
  - The corrections required by the completion criteria: name the CMA, and remove the IIIF 403 note.
  - The structure: `src/` → `public/js/` instead of `script.ts` → `script.js`; "never edit
    `public/js/`"; preview with `npx serve public`; `npm test` runs vitest.
  - The dependency rule: only dependencies that the constitution does not allow require updating
    the active spec first (decision Q1).

---

## 9. Decisions on the open questions

All five questions from the first draft were answered on 2026-12-09.

- **Q1 — Adding vitest.** The constitution is enough, and the spec is not changed. AGENTS.md is
  adjusted so that only dependencies the constitution does not allow require updating the spec (§8).
- **Q2 — HTML inside CMA descriptions.** Strip tags and decode basic entities in `normalize.ts`, then
  show plain text.
- **Q3 — Connection lost while reading a 2xx body.** "Source unreachable", not "malformed data": the
  cause is the dropped connection, so Retry makes sense (D11, §5).
- **Q4 — AGENTS.md.** Updated in this change, as the last task (§8).
- **Q5 — Artist display.** Confirmed as in D13.

Also changed on 2026-12-09:
- §6.3 Step B. The proxy and canvas tool are dropped. Images are downloaded unchanged, and the few
  that exceed the limits are resized by hand once.
- Node 26 is used locally, on Netlify and in `engines`.

Also changed on 2026-12-17:
- §7 Manual. Aligned with the methods actually used in the manual checks (T44, T45, T47): contrast by
  DevTools contrast checker or computed ratios; the nine failure types forced as listed there, with
  403/429/503/404 via a `js/config.js` override to `httpbin.org/status/<code>` because Chrome's Local
  Overrides cannot change a status code; successful Retry demoed from a fallback produced by request
  blocking instead of DevTools Offline.

No open questions remain.
