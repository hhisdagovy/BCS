# Fix Summary — HTML — 2026-06-07

**Hygiene report:** `.claude/reports/hygiene-2026-06-07-html.md`
**Auto-fixed:** 0 issues
**Flagged for manual action:** 5 issues

No PR opened — zero automatable issues found.

---

## Manual Action Required

### [CRITICAL-001] upgrade.html — missing auth guard
**File:** `/Users/hamza/BCS/upgrade.html`
**Action:** Add a `<script type="module">` block that imports `fetchMemberState` and `evaluateMemberStateAccess` from `/assets/js/supabase-auth-check.js`. Call `fetchMemberState` on load and redirect to `login.html` if no session is present. A paid-plan check is not required — upgrade is shown to authenticated users with an insufficient plan, so redirect-to-login for unauthenticated visitors is the correct guard.
**Reference pattern:** See `trade-planner.html` or `signal-history.html` for the exact import + call pattern.
**Why not auto-fixed:** Auth guard additions are security-sensitive; pipeline rules require Hamza review.

---

### [CRITICAL-002] admin.html — single-path admin check violates CLAUDE.md rule 9
**File:** `/Users/hamza/BCS/admin.html:1507–1533`, `assets/js/supabase-member-access.js:25–36`
**Action (recommended — option a):** Update `isStaffUser()` in `supabase-member-access.js` to perform the dual check: query `bcs_site_staff` OR `profiles.role IN ('admin','staff','owner','super_admin')`. This fixes every caller at once.
**Action (fallback — option b):** Add a second query inside `admin.html`'s init block: if `isStaffUser()` returns false, query `profiles` for `id = uid AND role IN ('admin','staff','owner','super_admin')` and allow access if a row is returned.
**Why not auto-fixed:** Changes to the dual admin check are security-sensitive; pipeline rules require Hamza review.

---

### [HIGH-001] 102 `overflow: hidden` violations across 23 HTML files
**Files:** dashboard.html (28), index.html (13), roadmap.html (7), trading-journal.html (7), signal-history.html (6), about/due-diligence.html (7), faq.html (4), contact.html (4), about.html (4), trade-planner.html (3), admin.html (2), login.html (2), reset-password.html (2), track-record.html (1), welcome-setup.html (1), maintenance.html (1), 8 guide files (10 total).
**Action:** Replace `overflow: hidden` with `overflow-x: clip` in inline `<style>` blocks. For 2D-clipping containers (image crops, phone mockups), use `overflow: clip` instead. 
**Exception — do NOT change:** `.faq-answer { max-height: 0; overflow: hidden }` in `about/due-diligence.html` — this drives the accordion height-transition animation and must stay as-is.
**Why not auto-fixed:** The hygiene report notes multiple exception types (accordion animations, 2D image-crop containers) that require per-instance review. With 102 instances across 23 files, a blanket replace without review risks breaking accordion UI and intentional 2D clipping. Recommend a dedicated manual pass through `dashboard.html` first (28 instances, highest risk due to sticky patterns) then the remaining files.

---

### [HIGH-002] maintenance.html — hardcoded footer HTML
**File:** `/Users/hamza/BCS/maintenance.html:314–319`
**Action:** Decide one of:
  - (a) Replace the inline `<div class="footer">` with `<script src="assets/js/footer-component.js"></script>` — use when the outage does not affect JS loading.
  - (b) Document this page as an explicit CLAUDE.md rule 6 exception in a new bullet under "Rules That Must Never Be Broken": _"maintenance.html: hardcoded footer is intentional — JS components may not load during full-site outages."_
**Why not auto-fixed:** Requires a product decision about outage-page resilience strategy.

---

### [HIGH-003] track-record.html — CLAUDE.md classification mismatch
**File:** `/Users/hamza/BCS/track-record.html:687`
**Action:** Decide one of:
  - (a) Reclassify in CLAUDE.md — move `track-record.html` from "Member (require auth + paid membership)" to "Root HTML (public/marketing)". This matches current implementation and homepage intent ("our public track record").
  - (b) Add the auth guard pattern (`fetchMemberState` + `evaluateMemberStateAccess`) to make the page actually member-gated.
**Note:** Option (a) is likely correct — the data fetched (`bcs_signals` closed rows, `bcs_signals_marketing_stats`) is the same data displayed on the public homepage.
**Why not auto-fixed:** Requires product intent decision from Hamza.
