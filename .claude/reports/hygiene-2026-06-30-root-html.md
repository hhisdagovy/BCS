# Code Hygiene Report — root-html — 2026-06-30

**Section scanned:** Root public HTML pages + auth pages
**Files covered:** `index.html`, `about.html`, `pricing.html`, `faq.html`, `roadmap.html`, `contact.html`, `book-demo.html`, `disclaimer.html`, `legal.html`, `terms.html`, `privacy.html`, `refund.html`, `cancellation.html`, `track-record.html`, `login.html`, `reset-password.html`
**Files read:** batch greps over all 16; `index.html` lines 3120–3150 read for context
**Scanned at:** 08:08 UTC

---

## Carried-Over Issues (Previous Cycle)

Previous report: `hygiene-2026-06-19-root-html.md`

| Issue ID | Original Report | Status in Code |
|----------|----------------|----------------|
| HIGH-001 | hygiene-2026-06-19-root-html.md (faq.html:243 accordion) | Resolved — no `overflow: hidden` found in faq.html |
| HIGH-002 | hygiene-2026-06-19-root-html.md (roadmap.html:864 panel) | Resolved — changed to `overflow: clip` with explanatory comment |
| HIGH-003 | hygiene-2026-06-19-root-html.md (track-record.html:764 sr-only) | Resolved — no `overflow: hidden` found in track-record.html |

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 2 |
| MEDIUM   | 0 |
| **Total**| 2 |

---

## Issues

### [HIGH-001] overflow:hidden on SVG chart container wrapper in index.html
**File:** `index.html:3128`
**Problem:** `.chart-svg-wrap` uses `overflow: hidden` to contain the equity curve SVG chart within an aspect-ratio box. CLAUDE.md rule 8 prohibits `overflow: hidden` everywhere; the correct replacement is `overflow: clip` (clips both axes without creating a BFC that breaks `position: sticky`).
**Impact:** `overflow: hidden` creates a block formatting context that would break any `position: sticky` descendant. No sticky children currently inside `.chart-svg-wrap`, but the rule is blanket. Introduced with the equity-curve panel section added after 2026-06-19.
**Fix:** Change `overflow: hidden` to `overflow: clip` on line 3128. (`overflow-x: clip` alone is insufficient — the chart wrapper needs vertical clipping too.)

---

### [HIGH-002] overflow:hidden on SVG element inside chart wrapper in index.html
**File:** `index.html:3132`
**Problem:** `.chart-svg-wrap svg` uses `overflow: hidden` to clip SVG drawing content to its viewport. CLAUDE.md rule 8 prohibits `overflow: hidden`.
**Impact:** Functional risk is low — this clips SVG content to the viewport, which is SVG-standard behavior. However, `overflow: clip` achieves the same result on modern browsers without creating a BFC side effect.
**Fix:** Change `overflow: hidden` to `overflow: clip` on line 3132.

---

## Investigated, Not Flagged

- `supabase.ts` (src/lib scan this run) — 6-line vestigial Vite-typed client, zero callers. Below the 20-line dead-code threshold. Documented in CLAUDE.md and memory. Not flagged.
- All 16 root pages — no real credentials (`eyJhbG`, Supabase anon keys, service role keys). Only `%%PLACEHOLDER%%` tokens where expected.
- All 16 root pages — no hardcoded `<nav>` or `<footer>` HTML.
- All 16 root pages — no `requireAuth` or `requireMember` accidentally applied to public pages.
- `faq.html`, `roadmap.html`, `track-record.html` — all three `overflow: hidden` violations from the 2026-06-19 report are resolved.

## Sections Scanned This Run (clean before root-html)

- **src-lib** — clean: 4 files; no createClient duplication (supabase.ts vestigial <20 lines), no credentials, all exports active
- **signal-pages** — clean: 6 HTML files; nav-placeholder present, no overflow:hidden, no credentials
- **guide-pages** — clean: 17 HTML files; nav-placeholder present, no overflow:hidden, no credentials; bcs-auth-pending CSS gate confirmed in place on all 17 member-gated pages

---

## Phase 2 — Fix Classification

| Issue    | File | Line | Automatable | Notes |
|----------|------|------|-------------|-------|
| HIGH-001 | index.html | 3128 | Yes — `overflow: hidden` → `overflow: clip` | Chart wrapper div |
| HIGH-002 | index.html | 3132 | Yes — `overflow: hidden` → `overflow: clip` | SVG element inside wrapper |

---

## Next Scan

All 12 sections visited this cycle. Cycle resets — next cycle starts from `backend`.
