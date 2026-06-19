# Code Hygiene Report — guide-pages — 2026-06-18

**Section scanned:** `pages/guides/` — 17 HTML files
**Files read:** 17 (batch greps) + 3 spot-checked (nvda-earnings-history, aapl-options-volume, tsla-trend-following)
**Scanned at:** automated run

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

### [HIGH-001] Auth script loads after guide content — flash of unauthorized content on all 17 member-gated guide pages

**Files:** All 17 files in `pages/guides/` (every file has `requirePlan`)
**Problem:** Every guide page places the `requirePlan` import+call in a `<script type="module">` block at the END of `<body>`, after all content sections. `type="module"` scripts are deferred — they execute after the document is fully parsed. `requirePlan` itself does async work (Supabase session check, member-state fetch) without hiding the page first. This means premium guide content is visible in the browser for the full async round-trip duration before unauthorized users are redirected.

**Affected file examples:**
| File | Content starts at line | requirePlan at line |
|------|----------------------|---------------------|
| `nvda-earnings-history.html` | 168 | 387 |
| `aapl-options-volume.html` | 389 | 758 |
| `tsla-trend-following.html` | 353 | 533 |
| `meta-regulatory-news.html` | 19 | 305 |
| `nvda-ai-sector-news.html` | content early | 1119 |

This pattern is consistent across all 17 guide pages — none of them hide content before the auth round-trip completes.

**Impact:** An unauthenticated visitor (or someone whose plan has lapsed) sees full premium guide content for ~300–1500ms (the Supabase round-trip) before being redirected to login or upgrade. On slow connections the content may be fully readable before redirect.

**Fix options (requires Hamza review — auth-guard change):**
1. **Recommended — hide body before check:** In each guide page's auth script block, add `document.body.style.visibility = 'hidden'` before calling `requirePlan`, then modify `requirePlan` (or add a wrapper) to restore `document.body.style.visibility = ''` on successful auth. This is a change to `supabase-auth-check.js` that affects all callers — needs review.
2. **Alternative — move script to `<head>`:** `type="module"` in `<head>` still defers execution, so content would still flash. Not a complete fix alone.
3. **Alternative per-page wrapper:** Wrap guide content in a `<div style="visibility:hidden" id="guide-content">`, set `visibility: visible` only after `requirePlan` passes. Requires 17 file changes and a modified `requirePlan` callback API.

Option 1 (modify `requirePlan` to hide/reveal body) is the cleanest fix with the least surface area. Any approach is a security-adjacent auth change — do not auto-apply.

---

## Investigated, Not Flagged

- **nav-placeholder:** Present on all 17 guide pages. Not flagged.
- **overflow:hidden:** Zero instances in any guide page. Not flagged.
- **Real credentials:** `tsla-delivery-production.html` imports `ALPHA_VANTAGE_KEY` from `../../assets/js/config.js` (the `%%PLACEHOLDER%%` token file). Uses the proper import pattern — not a hardcoded key. Not flagged.
- **Hardcoded nav/footer:** Zero instances. Not flagged.
- **Auth guard missing:** All 17 guide pages have `requirePlan`. The finding is about load ORDER, not presence.

---

## Next Scan

Next section in checklist: `root-html` (final section in this cycle).
