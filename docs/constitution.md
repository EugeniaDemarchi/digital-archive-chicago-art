# Project Constitution
**Status:** Approved.

## Principles
- **Simplicity:** Use vanilla TypeScript, HTML, and CSS without frameworks; the only development dependencies are `typescript` and `vitest`.
- **The spec governs:** Implement only what is in the active spec; if a decision is missing, stop and ask.
- **Separate logic from the interface:** Keep data and transformations in pure modules without DOM access, testable without a browser.
- **Tests as a gate:** Do not close a task while tests are failing.
- **The site never stays empty:** If the data source fails, show content from the local JSON fallback and a truthful message.
- **Basic accessibility:** Images have alt text, the modal is keyboard-accessible, and contrast meets AA.
- **Language:** Write all code, interface text, documentation, and specs in English.

**Version:** 0.1.0 | **Ratification:** 2026-12-03 | **Last updated:** 2026-12-03
