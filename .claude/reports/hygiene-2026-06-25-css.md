# Code Hygiene Report — css — 2026-06-25

**Section scanned:** `assets/css/` — global.css, signal-style.css, guide-style.css, news-style.css
**Files read:** 4
**Scanned at:** automated run

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| **1** |

---

## Carried-Over Issues (Previous Cycle)

| Issue ID | Original Report | Status in Code |
|----------|----------------|----------------|
| HIGH-001 | hygiene-2026-06-17-css.md | RESOLVED — all 10 signal-style.css violations fixed |
| HIGH-002 | hygiene-2026-06-17-css.md | RESOLVED — guide-style.css:22 (.guide-hero) fixed |
| HIGH-003 | hygiene-2026-06-17-css.md | RESOLVED — news-style.css:23 (.news-card) fixed |

---

## Issues

### [HIGH-001] guide-style.css — `overflow-x: hidden` on `.guide-content` (mobile breakpoint)

**File:** `assets/css/guide-style.css:381`
**Problem:** Inside `@media (max-width: 768px)`, `.guide-content` uses `overflow-x: hidden`, which creates a scroll container and breaks `position: sticky` on any descendant (CLAUDE.md rule 8). The rule requires `overflow-x: clip` — which clips content without creating a scroll container and thus does not suppress sticky positioning.
**Impact:** Currently `.guide-content` has no sticky descendants, so there is no visible breakage. But the violation establishes a rule exception on the mobile path that would silently break any future sticky element (e.g. sticky sub-navigation, sticky callout box) inside guide content on mobile.
**Fix (automatable):** `overflow-x: hidden` → `overflow-x: clip` at line 381.

---

## Investigated, Not Flagged

- **global.css** — no `overflow: hidden`, `overflow-x: hidden`, or `overflow-y: hidden` instances. Clean.
- **signal-style.css** — no `overflow: hidden` instances. Previously-fixed violations from 2026-06-17 confirmed resolved.
- **news-style.css** — no `overflow: hidden` instances. Previously-fixed violation from 2026-06-17 confirmed resolved.
- **guide-style.css:381 — not a new pattern** — this line was present in the codebase before the 2026-06-17 scan but was not caught because that cycle's scan only searched for `overflow: hidden` (shorthand), not single-axis `overflow-x: hidden` or `overflow-y: hidden` variants. Both forms create a scroll container and both are prohibited by CLAUDE.md rule 8.
- **crm/styles.css:781 — overflow-y: hidden** — `.calendar-week-shell` pairs `overflow-x: auto` with `overflow-y: hidden`. This is a dedicated horizontal scroll container; `overflow-y: hidden` prevents vertical bleed within the scroll layer. No sticky descendants exist within this component. Not flagged (legitimate modal/scroll-widget use).
- **CSS variable compliance** — all four files use `var(--primary-gold)`, `var(--dark-bg)`, etc. consistently. No raw hex values appear outside `:root` variable definitions (except one `#050810` in global.css mobile nav overlay — single occurrence, below the 3-occurrence threshold for flagging).
- **Hardcoded colors** — none of the BCS CSS variable hex values appear in non-global.css files. Clean.

---

## Next Scan

Next section in checklist: `src-lib`.
