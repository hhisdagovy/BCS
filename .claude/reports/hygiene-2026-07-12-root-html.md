# Code Hygiene Report — root-html — 2026-07-12

**Section scanned:** Root public/marketing HTML pages — `index.html`, `about.html`, `pricing.html`, `faq.html`, `roadmap.html`, `contact.html`, `book-demo.html`, `disclaimer.html`, `legal.html`, `terms.html`, `privacy.html`, `refund.html`, `cancellation.html`, `track-record.html`, `login.html`, `reset-password.html`
**Files read:** 16 (batch grep pass; targeted reads on flagged files)
**Scanned at:** 2026-07-12 (cycle 4, final section)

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

### [HIGH-001] `overflow-x: hidden` on `body` across 7 legal/marketing pages
**File:** `pricing.html:15`, `legal.html:15`, `disclaimer.html:15`, `refund.html:15`, `cancellation.html:15`, `privacy.html:15`, `terms.html:15`
**Problem:** All seven files contain the identical inline rule `body { overflow-x: hidden; }`. CLAUDE.md rule 8 is explicit: never use `overflow: hidden` (including single-axis `overflow-x`/`overflow-y: hidden`) — always use `overflow-x: clip`, because `hidden` breaks `position: sticky` on descendants. This is the same class of bug that was fixed on `index.html` in cycle 3 (HIGH-001/002, `.chart-svg-wrap`), just reapplied at the `body` level across the legal-page template these 7 files share.
**Impact:** Any `position: sticky` element added inside any of these 7 pages (sticky nav, sticky CTA, sticky TOC sidebar) will silently stop sticking, reproducing the exact bug class CLAUDE.md rule 8 was written to prevent. Currently latent (no sticky element present yet on these specific pages as far as grep shows), but it is a live landmine identical in shape to the previously-fixed index.html bug.
**Fix:** Change `overflow-x: hidden;` to `overflow-x: clip;` on line 15 of each of the 7 files. Single-line change per file, mechanical, no behavior change to current layout (clip and hidden render identically absent a sticky descendant).

---

## Investigated, Not Flagged

- **index.html `.chart-svg-wrap` / `.chart-svg-wrap svg` (lines 3114, 3118)** — cycle 3's HIGH-001/HIGH-002 fix (PR #372) confirmed still in place: both now read `overflow: clip`. Reconfirmed resolved.
- **index.html large inline `<style>` block** — not flagged. Permanent documented CLS exception per CLAUDE.md ("index.html — permanent CLS exception"). Not a finding.
- **reset-password.html missing `#nav-placeholder`** — re-confirmed as intentional per cycle-1 investigation (2026-06-19 report): standalone minimal auth page, no hardcoded nav/footer HTML present either, so rule 6 is not violated. Not re-flagged.
- **Hardcoded nav/footer HTML** — grep for `<nav ` at body-start across all 16 files returned zero hits. All pages either use `#nav-placeholder` + `nav-component.js` or (reset-password.html) have no nav at all.
- **Credentials** — grep for `eyJhbG`, live `supabase.co` anon-key patterns, `service_role` across all 16 files returned zero non-`%%PLACEHOLDER%%` hits. Clean.
- **Auth guards on public pages** — grep for `requireAuth`/`requireMember` across all public pages (excluding track-record.html, which legitimately uses member-state helpers for its simulator) returned zero hits. No accidental gating of public pages.
- **Dead code / duplication 20+ lines** — no new 20+-line duplicate blocks or confirmed-dead 20+-line exports surfaced in this pass beyond the overflow-x:hidden pattern (which is a 1-line duplicate per file, under the 20-line duplication threshold, and is reported instead as a rule-8 violation).

---

## Status of Known Issues (carried from prior cycles)

| Issue | Status |
|-------|--------|
| index.html `.chart-svg-wrap` `overflow: hidden` (cycle 3 HIGH-001) | RESOLVED — confirmed `overflow: clip` at line 3114 |
| index.html `.chart-svg-wrap svg` `overflow: hidden` (cycle 3 HIGH-002) | RESOLVED — confirmed `overflow: clip` at line 3118 |
| reset-password.html missing nav-placeholder (cycle 1 note) | Not an issue — reconfirmed intentional, no action needed |

---

## Carried-Over Issues (Previous Cycle)

None outstanding. Both prior-cycle HIGH findings (index.html chart wrapper overflow) are resolved and reconfirmed above. This report's single finding (HIGH-001, body-level `overflow-x: hidden` on 7 legal pages) is new to this cycle — not present in the 2026-06-19 or 2026-06-30 root-html reports.

---

## Next Scan

This was the final section of cycle 4 (root-html). Cycle reset should be triggered by the orchestrator — this agent does not reset the state file itself.
