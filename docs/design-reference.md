# Design Reference — Museo Reina Sofía

Input material for a future visual redesign spec (002). Measured on 2026-12-09 from
https://www.museoreinasofia.es/colecciones (1024 px viewport) and compared with the
current `style.css`. This is reference, not a spec: nothing here is approved for
implementation until spec 002 says so.

## 1. Typography: three families, one role each

| Role | Reina Sofía font | Usage | Free alternative (Google Fonts) |
|---|---|---|---|
| Display titles | PF DIN Text Pro (commercial) | Extra-black weight, UPPERCASE, letter-spacing -2%, line-height ~1.02 | Barlow (900) |
| UI: nav, buttons, labels | Work Sans | 12–14 px, weight 600, often UPPERCASE, letter-spacing -2% | Work Sans (same) |
| Body text and metadata | Source Serif | Metadata 14 px; body 17 px with line-height 1.6; color `#636363` | Source Serif 4 (same) |

Current project: Inter Tight (sans) + EB Garamond (serif), without fixed roles.

## 2. Type scale

Reina Sofía uses a small, fixed set of sizes:

| px | 12 | 14 | 17 | 20 | 28 | 48 | 64 | 88 |
|---|---|---|---|---|---|---|---|---|
| Typical use | small labels | UI, metadata | body | card titles | subtitles | section titles | large titles | page title |

Current project: many ad-hoc `clamp()` values. Some are ineffective or extreme:
- `clamp(3rem, 2vw, 3.5rem)` — minimum is larger than the preferred value, so it never scales.
- `clamp(0.8rem, 10vw, 8rem)` — range too wide to stay predictable.

## 3. Letter-spacing

- Reina Sofía: **negative** tracking (-2%) on display and UI text → compact, dense look.
- Current project: **positive** tracking (`0.15rem`) on titles → the opposite effect.

## 4. Color

The palette already matches Reina Sofía closely:

| Reina Sofía | Current variable |
|---|---|
| `#f0f1e9` | `--color-hbg-menu-clicked` |
| `#323329` | `--color-hbg-menu` |
| `#44472e` | `--color-hbg-nav-displayed-clicked` |
| `#27281d` | `--color-hbg-menu-displayed` |
| `#636363` (secondary text) | — (project uses `#999`) |

**Accessibility issue:** `--color-text-muted: #999` on white has a contrast ratio of
~2.8:1 and fails WCAG AA (constitution, principle 6). Reina Sofía's `#636363` is ~6:1 and passes.

## 5. Layout and images

- Artwork grid: 4-column masonry with generous gaps (~4rem at 1024 px).
- Images keep their natural aspect ratio (no cropping).

## Open questions for spec 002

- Keep the yellow accent `--color-main: #f3fb83` as the project's own identity, or drop it?
- Adopt the three-family system, or keep Inter Tight + EB Garamond with fixed roles?
- Masonry grid (natural ratios) or a uniform grid?
