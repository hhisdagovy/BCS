# Code Hygiene Report — css — 2026-06-17

**Section scanned:** `assets/css/` — global.css, signal-style.css, guide-style.css, news-style.css
**Files read:** 4
**Scanned at:** automated run

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 3 |
| MEDIUM   | 0 |
| **Total**| 3 |

---

## Issues

### [HIGH-001] 10 `overflow: hidden` violations in signal-style.css

**File:** `assets/css/signal-style.css` — lines 219, 1016, 1152, 1822, 1908, 2051, 2085, 2260, 2361, 2465
**Problem:** Ten selectors use `overflow: hidden`, which creates a scroll container and breaks `position: sticky` on any descendant (CLAUDE.md rule 8).
**Impact:** Any future sticky element inside these components (e.g. sticky header inside a card, sticky TOC) would silently stop working.
**Fix:** Replace each with the appropriate clip variant — details below:

| Line | Selector | Current | Fix | Reason |
|------|----------|---------|-----|--------|
| 219 | `.news-card` | `overflow: hidden` | `overflow: clip` | border-radius:15px card container |
| 1016 | `.main-footer` | `overflow: hidden` | `overflow-x: clip` | layout section with position:relative |
| 1152 | `.footer-social a` | `overflow: hidden` | `overflow: clip` | circular anchor (border-radius:50%) |
| 1822 | `.sp-phone-screen` | `overflow: hidden` | `overflow: clip` | phone mockup (border-radius:26px) |
| 1908 | `.sp-contract h5` | `overflow: hidden` | `overflow-x: clip` | text truncation with text-overflow:ellipsis |
| 2051 | `.sp-why-marquee-wrap` | `overflow: hidden` | `overflow-x: clip` | marquee scrolling container |
| 2085 | `.sp-why-card` | `overflow: hidden` | `overflow: clip` | card with border-radius:18px |
| 2260 | `.sp-strategy-card` | `overflow: hidden` | `overflow: clip` | card with border-radius:18px |
| 2361 | `.sp-tool-card` | `overflow: hidden` | `overflow: clip` | card with border-radius:18px |
| 2465 | `.sp-cta-card` | `overflow: hidden` | `overflow: clip` | CTA card, position:relative |

---

### [HIGH-002] `overflow: hidden` in guide-style.css

**File:** `assets/css/guide-style.css:22`
**Problem:** `.guide-hero` uses `overflow: hidden` on a `position: relative` section — violates CLAUDE.md rule 8.
**Impact:** Same as HIGH-001 — would silently break any sticky descendant in the guide hero.
**Fix:** Replace `overflow: hidden` with `overflow-x: clip` (hero section clips horizontal decorative content only).

---

### [HIGH-003] `overflow: hidden` in news-style.css

**File:** `assets/css/news-style.css:23`
**Problem:** `.news-card` uses `overflow: hidden` on a `border-radius: 15px` card — violates CLAUDE.md rule 8.
**Impact:** Same as HIGH-001.
**Fix:** Replace `overflow: hidden` with `overflow: clip` (clips both axes to enforce border-radius without creating scroll container).

---

## Investigated, Not Flagged

- **Hardcoded colors in global.css:253** — `#050810` appears once outside the variable definition (inside the mobile nav overlay rule). Only 1 occurrence outside the `:root` block; threshold for flagging is 3+. Not flagged.
- **Hardcoded colors in signal-style.css, guide-style.css, news-style.css** — none of the BCS CSS variable hex values (`#b3a17d`, `#E2CFB5`, `#080B0F`, `#050810`, `#A0A0A0`, `#2a571f`, `#FF3B3B`) appear in any of the three non-global files. All color usage goes through `var()`. Clean.
- **global.css** — no `overflow: hidden` instances. Clean.

---

## Next Scan

Next section in checklist: `src-lib`.
