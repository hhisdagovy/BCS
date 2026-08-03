# Code Hygiene Report — member-pages — 2026-07-06

**Section scanned:** `dashboard.html`, `trading-journal.html`, `signal-history.html`, `account.html`, `trade-planner.html`, `upgrade.html`, `track-record.html` — auth guard load order, overflow rule, credentials
**Files read:** 7 (batch grep, then targeted read of `upgrade.html`)
**Previous report:** `hygiene-2026-06-24-member-pages.md` (HIGH-001: `bcs-auth-pending` gate missing on 5 pages)
**Scanned at:** 2026-07-06

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| 1 |

---

## Carried-Over Issues (Previous Cycle)

| Issue ID | Original Report | Status in Code |
|----------|----------------|----------------|
| HIGH-001 | hygiene-2026-06-24-member-pages.md | RESOLVED — `bcs-auth-pending` gate confirmed present on all 6 member-gated pages (dashboard, account, signal-history, trading-journal, trade-planner, upgrade). `track-record.html` correctly has no gate (public page). |

---

## Issues

### [HIGH-001] `upgrade.html` uses `overflow-x: hidden` on `body` — violates CLAUDE.md rule 8

**File:** `upgrade.html:15`
**Problem:** `body { overflow-x: hidden; }` inside the page's inline `<style>` block. CLAUDE.md rule 8 requires `overflow-x: clip` everywhere instead of any `overflow: hidden` variant — `hidden` creates a scroll container that breaks `position: sticky` in descendant elements (this is the documented root cause of a prior sticky-sidebar bug, per `.claude/MEMORY.md`).
**Impact:** Any current or future `position: sticky` element inside `upgrade.html` (e.g. a sticky pricing card, sticky CTA bar) will silently fail to stick because the `body` element establishes a clipped scrolling context. Same risk class as the `crm/styles.css` HIGH-003 fix (2026-05-26) and the `agents/index.html` HIGH-001 fix (cycle 3).
**Fix:** Replace with `overflow-x: clip;` on `body` (single-line, no behavior change for the horizontal-scroll-prevention use case `overflow-x` is serving here — `clip` still prevents horizontal scrollbars but does not create a new scroll container, so `position: sticky` descendants keep working).

---

## Investigated, Not Flagged

- **`bcs-auth-pending` gate on all 6 member-gated pages** — confirmed present via `grep -l "bcs-auth-pending"` on dashboard.html, account.html, signal-history.html, trading-journal.html, trade-planner.html, upgrade.html. Standing HIGH from 2026-06-24 (5 of 6 pages missing the gate) stays resolved this cycle — same status as the 2026-07-01 (PR #388) fix. Do not re-flag unless a page loses the gate.
- **`track-record.html`** — no `bcs-auth-pending` gate and no `requireAuth`/`requireMember` call, correctly public per CLAUDE.md classification (fixed HIGH-003 from 2026-06-07 hygiene cycle).
- **Credentials** — no real Supabase URLs, anon keys, or service-role keys found across all 7 pages (`eyJhbG`, `supabase.co.*anon`, `service_role` all zero matches outside `%%PLACEHOLDER%%`).
- **`upgrade.html` auth guard** — uses `requireAuth('/login.html')` at line 312 (`import` at line 310), correctly gated with `bcs-auth-pending` sync CSS class added before the script runs (line 10-11). No content-flash regression.
- **Overflow elsewhere in the 7 pages** — only the one `body { overflow-x: hidden; }` instance in `upgrade.html`; no other `overflow: hidden` / `overflow-x: hidden` / `overflow-y: hidden` matches in the other 6 pages.

---

## Next Scan

Next section in checklist (cycle 4, section 6): `js` (assets/js/, excluding auth files).
