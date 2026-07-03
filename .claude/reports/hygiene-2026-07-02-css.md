# Code Hygiene Report — css — 2026-07-02

**Section scanned:** `assets/css/` — global.css, signal-style.css, guide-style.css, news-style.css, nav-premium.css, signal-channels.css, fontawesome-subset.css
**Files read:** 7
**Scanned at:** 12:52 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| 1 |

---

## Issues

### [HIGH-001] signal-channels.css — `overflow-x: hidden` on desktop carousel viewport
**File:** `assets/css/signal-channels.css:428`
**Problem:** Inside `@media (min-width: 1201px)`, `.sc2-carousel-viewport` overrides its base `overflow-x: auto` to `overflow-x: hidden` once nav arrows are hidden and cards fit the row. CLAUDE.md rule 8 requires `overflow-x: clip` instead of `overflow-x: hidden` in all cases, since `hidden` creates a scroll container that breaks `position: sticky` on any descendant.
**Impact:** No visible breakage today (no sticky descendants in `.sc2-carousel-viewport`), but it is a live violation of a documented rule and would silently break any future sticky element added inside the carousel (e.g. a sticky card header) at desktop width.
**Fix:** Change `overflow-x: hidden;` to `overflow-x: clip;` at line 428.

---

## Investigated, Not Flagged

- **signal-channels.css:268, 415** — `overflow-y: hidden` paired with `overflow-x: clip` on `.sc2-card-name` (text truncation) and `.stock-row-detail` (accordion collapse). Consistent with the accepted pattern from the 2026-06-25 report (single-axis `overflow-y: hidden` on non-sticky components is not the prohibited pattern — only `overflow-x: hidden`/`overflow: hidden` are).
- **nav-premium.css** — no overflow violations, no hardcoded credentials, imports only a Google Fonts stylesheet (pre-existing convention, not a new framework).
- **CSS variable compliance** — checked all BCS hex values (`#b3a17d`, `#E2CFB5`, `#080B0F`, `#050810`, `#A0A0A0`, `#2a571f`, `#FF3B3B`) across nav-premium.css and signal-channels.css: zero raw occurrences. Both files use `var(--light-text)` etc. or intentionally distinct accent colors (`#4ade80` green, `#f87171` red, `#f59e0b` amber) for sentiment/status indicators, not brand palette overlap — not a compliance issue.
- **guide-style.css:381** — prior HIGH-001 (2026-06-25) confirmed still resolved (`overflow-x: clip`).
- **Credentials** — no `eyJ`, `supabase.co`, or API key patterns found in any CSS file.
- **@import usage** — `signal-style.css` still correctly `@import url('./global.css')`; `guide-style.css` still does not import global.css (per convention, loaded alongside global.css in HTML head).
- **Dead selector spot-check** — `.sc2-*` and `.sp-*` prefixed classes in signal-channels.css/signal-style.css are actively referenced in dashboard/signal page JS and HTML; no orphaned 20+ line blocks found.

---

## Next Scan

Next section in checklist per rotating cycle: continue with pending section per state file.
