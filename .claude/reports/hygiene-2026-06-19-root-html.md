# Code Hygiene Report — root-html — 2026-06-19

**Section scanned:** Root public HTML pages + auth pages
**Files covered:** `index.html`, `about.html`, `pricing.html`, `faq.html`, `roadmap.html`, `contact.html`, `book-demo.html`, `disclaimer.html`, `legal.html`, `terms.html`, `privacy.html`, `refund.html`, `cancellation.html`, `track-record.html`, `login.html`, `reset-password.html`
**Files read:** 16 (batch greps over all 16; 3 files read for context)
**Scanned at:** 08:08 UTC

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

### [HIGH-001] overflow:hidden on accordion collapse in faq.html
**File:** `faq.html:243`
**Problem:** `.faq-answer` uses `overflow: hidden` to clip collapsed accordion content during the `max-height: 0` → expanded animation. CLAUDE.md rule 8 prohibits `overflow: hidden` everywhere; the prescribed replacement is `overflow-x: clip`.
**Impact:** `overflow: hidden` creates a new block formatting context that breaks any `position: sticky` descendants. No sticky elements are currently inside `.faq-answer`, but the rule is blanket.
**Fix:** Change to `overflow: clip` — clips both axes without creating a BFC, so sticky descendants remain unaffected and the `max-height` accordion animation continues to work. (`overflow-x: clip` alone is insufficient here because it only clips horizontally; the accordion needs vertical clipping.)

---

### [HIGH-002] overflow:hidden on expandable panel in roadmap.html
**File:** `roadmap.html:864`
**Problem:** `.rm-card-detail` uses `overflow: hidden` to clip collapsed roadmap card detail panels during the `max-height: 0` → `120px` expand animation. Same CLAUDE.md rule 8 violation as HIGH-001.
**Impact:** Same BFC concern as HIGH-001; no sticky elements currently at risk but non-compliant.
**Fix:** Change to `overflow: clip` for the same reason as HIGH-001.

---

### [HIGH-003] overflow:hidden in visually-hidden accessibility pattern in track-record.html
**File:** `track-record.html:764`
**Problem:** Inside a `@media` query, `.tr-table thead` uses the classic screen-reader-only CSS pattern: `position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap`. The `overflow: hidden` is part of this accessibility helper to prevent the 1×1px element from leaking any visual overflow. Violates CLAUDE.md rule 8.
**Impact:** Minimal functional risk (`position: absolute` removes it from flow; no sticky child). Still non-compliant.
**Fix:** Change `overflow: hidden` to `overflow: clip`. The visually-hidden pattern functions identically — the `clip: rect(0 0 0 0)` CSS2 property performs the actual visual cropping; `overflow: clip` handles the overflow edge case without a BFC side effect.

---

## Investigated, Not Flagged

- `reset-password.html` — missing `nav-placeholder` but also has zero nav/footer HTML. This is a standalone minimal auth page (compare: `login.html` has the nav component). No hardcoded nav or footer is present, so rule 6 is not violated. Flagged for awareness: the page has no nav; if a nav is ever added, it must use `nav-component.js`.
- `dashboard.html:512` — `overflow: hidden` on the accordion collapse container. Previously examined and marked intentional in the 2026-06-09 member-pages scan. Not re-flagged here; the same pattern in faq.html and roadmap.html is flagged above since those pages were not previously reviewed.
- All 16 root pages — no real credentials (`eyJhbG`, Supabase anon keys, service role keys). Only `%%PLACEHOLDER%%` tokens where expected.
- All 16 root pages — no hardcoded `<nav>` or `<footer>` HTML.
- All 16 root pages — no `requireAuth` or `requireMember` accidentally applied to public pages.

---

## Phase 2 — Fix Classification

All three HIGH issues involve `overflow: hidden` variants where the required fix is **`overflow: clip`** (not `overflow-x: clip`).

The pipeline's auto-fix template prescribes `overflow-x: clip`, which would break accordion animations by not clipping vertical overflow. The correct replacement for all three cases is `overflow: clip`. This is a clear, safe substitution but deviates from the auto-fix template — flagging for Hamza's review rather than auto-applying.

| Issue    | File | Line | Automatable | Notes |
|----------|------|------|-------------|-------|
| HIGH-001 | faq.html | 243 | No — needs `overflow: clip`, not `overflow-x: clip` | Accordion collapse |
| HIGH-002 | roadmap.html | 864 | No — needs `overflow: clip`, not `overflow-x: clip` | Expandable card |
| HIGH-003 | track-record.html | 764 | No — needs `overflow: clip`, not `overflow-x: clip` | sr-only a11y pattern |

---

## Next Scan

This is the **final section** of the cycle (section 12/12). After this run the state resets and the next cycle begins from `backend`.
