# Traceability 001 — Resilient data source

**Task:** T52 (final validation, RF by RF) · **Date:** 2026-12-17 · **Verdict:** spec 001 is fulfilled.
**Spec:** [spec.md](spec.md) · **Plan:** [plan.md](plan.md) · **Tasks:** [tasks.md](tasks.md)

## Results
- Type-check (`tsc -p tsconfig.json --noEmit`): no errors.
- `npm test`: 21 test files, 302 of 302 tests passed.
- `npm run build`: completed with no errors.

## Method
The table was built from the vitest JSON report, so it lists only tests that passed. Each test is
matched to the RFs named at the start of its name (plan §7: `"RF-15: …"`). Lists (`RF-5, RF-89`,
`RF-79/RF-80`) count for each RF named. Ranges (`RF-7–RF-20`) were counted separately: every RF below
has at least one passing test that names it directly, so no RF relies on a range alone.

## Functional requirements

| RFs | Area | Passing tests (count per RF) | Test files |
|---|---|---|---|
| RF-1–RF-6 | Collection and source | 1–4 | config, cma, main, collection |
| RF-7–RF-20 | Failure classification, timeout | 1–5 | request, classify, cma, collection |
| RF-21–RF-29 | Incomplete artworks | 1–4 | normalize, collection, view, types |
| RF-30–RF-31 | Initial loading | 8 each | gallery-state, view, controller, fallback, config |
| RF-32–RF-38 | Fallback and messages | 1–11 | messages, collection, gallery-state, main, view |
| RF-39–RF-57 | Retry policy | 1–4 | cma, controller, gallery-state, main, view, collection |
| RF-58–RF-64 | Fallback unavailable | 1–9 | fallback, messages, view, gallery-state, controller |
| RF-65–RF-72 | Artwork detail | 2–6 | controller, gallery-state, main, view, cma, messages |
| RF-73–RF-81 | Local fallback content | 2–6 | fallback-content (over the committed data), select, snapshot, normalize |
| RF-82–RF-88 | Source attribution in the interface | — | **T43 [MANUAL]**, checked |
| RF-89 | No AIC text on the page | 1 (scans `src/` and `public/` for "artic.edu") | config, plus **T43** |
| RF-90 | Empty search or category result | 3 | view |
| RF-91–RF-92 | Detail fields | 2–3 | view |

Test files are in `tests/`, named `<name>.test.ts`.

## Non-functional requirements

| Requirement | Evidence |
|---|---|
| Security | 3 passing "Security NFR:" tests in `tests/security.test.ts` |
| Waiting time (8 s per attempt, 16 s at most) | Automated tests: RF-15 (timeout at 8 000 ms) and RF-45 (no automatic retry except for 5xx) |
| Accessibility: AA contrast | **T44 [MANUAL]**, checked (message 12.6:1, Retry 12.8:1) |
| Accessibility: keyboard | **T44 [MANUAL]**, checked (Tab, Enter, Space) |
| Language (English) | Covered indirectly: see note 1 |

## Completion criteria

| Criterion (spec "Completion criteria") | Status |
|---|---|
| Every RF has a passing automated test, except RF-82 to RF-89, checked manually | Met |
| Local fallback content (RF-73–RF-81) verified by automated tests over the fallback data | Met (`fallback-content.test.ts`) |
| The Security NFR has a passing automated test | Met |
| AA contrast and keyboard access to Retry checked manually | Met (T44) |
| Manual demo of the nine gallery failure types | Met (T45) |
| Manual demo of "fallback unavailable" | Met (T46) |
| Manual demo of a successful Retry keeping search and category | Met (T47) |
| Manual demo of a live artwork detail | Met (T48) |
| AGENTS.md is updated | Met (T51, tests in `docs.test.ts`) |
| README.md is corrected | Met (T50, tests in `docs.test.ts`) |
| `npm run build` completes without errors | Met |

The spec lists no open questions.

## Notes
1. **Language NFR:** no single test or manual task is dedicated to it. The evidence is the messages
   tests, which match the spec's English message tables word for word, plus the T43 review and the
   constitution. This is not counted as a gap, but it is the thinnest link in the chain.
2. **Where the table lives:** first given in the T52 report, then saved here at the project owner's
   request (AGENTS.md: no changes to `specs/` without being asked).
