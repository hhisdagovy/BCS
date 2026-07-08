# Code Hygiene Report — signal-pages — 2026-07-08

**Section scanned:** `pages/signals/*.html` — aapl-signal.html, amzn-signal.html, meta-signal.html, nvda-signal.html, spy-signal.html, tsla-signal.html
**Files read:** 6 (plus `pages/signals/manifest.json` checked for relevance, not applicable)
**Scanned at:** 08:11 UTC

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

### [HIGH-001] Identical 29-line inline script block copy-pasted across all 6 signal pages
**File:** `pages/signals/aapl-signal.html:270-298`, `amzn-signal.html`, `meta-signal.html`, `nvda-signal.html`, `spy-signal.html`, `tsla-signal.html` (same block, byte-identical, in each file's closing `<script>` before `</body>`)
**Problem:** Each signal page ends with an identical inline `(function () { ... })()` block handling two unrelated concerns: (1) computing the `.sp-why-marquee` track shift on resize/load, and (2) wiring an `IntersectionObserver` for `.sp-reveal` scroll-reveal animation. MD5 checksum of the block is identical across all 6 files (`e15250fc2962619f11f1dfe9ee9570f8`), confirming byte-for-byte duplication, not independent convergent code.
**Impact:** 174 lines of logic (29 lines x 6 files) live in 6 separate places. Any future bug fix or behavior change (e.g. adjusting the reveal threshold, fixing the marquee shift calculation) requires editing all 6 files identically — a missed file silently drifts and creates inconsistent UX between signal pages. This is exactly the class of genuinely-reused code CLAUDE.md's page-layout section calls out as the exception to "keep it inline": logic reused across multiple pages should not stay duplicated inline.
**Fix:** Extract this block to a small shared file, e.g. `assets/js/signal-page-reveal.js`, and load it via `<script src="../../assets/js/signal-page-reveal.js"></script>` on all 6 pages in place of the inline block. This does not conflict with the "marketing/signal pages stay inline" convention in CLAUDE.md — that convention is for page-specific content, and this block explicitly is not page-specific (it is verbatim-identical across every signal page). Recommend flagging to Hamza/JS owner since it touches all 6 live pages; not a DB or auth change, low risk to extract given the block has no page-specific values.

---

## Investigated, Not Flagged

- **Nav/footer components:** All 6 pages load `nav-component.js` and `footer-component.js` via `<script src>` and use `#nav-placeholder` / `#footer-placeholder` divs with `data-nav-type="public"`. No hardcoded `<nav>` or `<footer>` HTML found. Compliant with CLAUDE.md boilerplate.
- **Credentials:** No real API keys, JWT tokens, or Supabase URLs found in any signal page. No `POLYGON`, `ALPHA_VANTAGE`, or `FINNHUB` references at all in these 6 files (these pages don't inline pricing-data keys — that's `trend-strength.js`, `power-hour-momentum.js`, `signal-chart.js` per CLAUDE.md, which are out of scope for this section).
- **`overflow: hidden`:** Zero instances across all 6 files. All clean on `overflow-x: clip` convention (or simply don't set overflow).
- **Auth guards:** Confirmed these pages are correctly public (`data-nav-type="public"`) and carry no `requireAuth`/`requireMember` calls, consistent with signal pages being public marketing pages per CLAUDE.md file map. The one `<script type="module">` block present is an explicit no-op comment: `/* Signal pages are publicly viewable - guide pages handle their own auth */` — this is intentional documentation, not dead code.
- **Inline `<style>`/`<script>` per-page content:** Reviewed hero, strategy, and tools section markup differences across all 6 pages (diff counts 192-223 lines vs aapl baseline) — these are legitimate per-ticker content differences (ticker symbol, description, stat chips, strategy detail), not duplication. Consistent with the "marketing/signal pages stay inline" convention in CLAUDE.md.
- **manifest.json:** Confirmed present in `pages/signals/`, not an HTML page, out of scope for this scan's file-type checks; no credential or code content to review.

---

## Next Scan

Next section in checklist: per the weekly day-of-week rotation, section `edge` (`supabase/functions/`) is Thursday's default; confirm against `.claude/hygiene-state.json` rotation order for the next unvisited named section.
