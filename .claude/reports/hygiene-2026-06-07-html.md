# Code Hygiene Report — HTML — 2026-06-07

**Section scanned:** Root HTML pages (`/Users/hamza/BCS/*.html`) and `pages/` directory (`pages/signals/`, `pages/guides/`)
**Files read:** 51 (27 root HTML + 6 signal pages + 17 guide pages + 1 about/due-diligence.html)
**Scanned at:** 14:21 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 2 |
| HIGH     | 3 |
| MEDIUM   | 0 |
| **Total**| **5** |

---

## Issues

### [CRITICAL-001] upgrade.html has no auth guard — listed as member-gated page in CLAUDE.md

**File:** `/Users/hamza/BCS/upgrade.html`
**Problem:** `upgrade.html` is listed under "Member (require auth + paid membership)" in CLAUDE.md and uses `data-nav-type="internal"`, indicating it is an internal member page. The file contains zero auth imports, no `requireAuth`, no `requireMember`, no `fetchMemberState`, and no session check. Any unauthenticated visitor who navigates directly to `/upgrade.html` sees the full page without any redirect to login.
**Impact:** An unauthenticated user can view the upgrade page. The page itself contains no sensitive member data (it is a static upsell page), so the direct data exposure risk is low. However, it violates CLAUDE.md rule 3 ("Never remove auth guards from member or admin pages") and breaks the consistent session-verification pattern that every other member page enforces. It also sets a precedent that `data-nav-type="internal"` alone is sufficient for access control, which it is not.
**Fix:** Add the same auth initialization pattern used by `trade-planner.html` and `signal-history.html`. At minimum, add a `<script type="module">` block that imports `fetchMemberState` and `evaluateMemberStateAccess` from `/assets/js/supabase-auth-check.js`, calls `fetchMemberState`, and redirects to `login.html` if no session is present. Since `upgrade.html` is shown to users who have a session but lack the right plan, a check that redirects to `login.html` when unauthenticated (without requiring a paid plan) is the correct guard.

---

### [CRITICAL-002] admin.html uses single-path auth check — CLAUDE.md requires dual check

**File:** `/Users/hamza/BCS/admin.html:1507–1533`
**Problem:** `admin.html` imports `isStaffUser` from `supabase-auth-check.js` and gates access on `await isStaffUser(supabase)`. The `isStaffUser` function (defined in `assets/js/supabase-member-access.js:25–36`) queries only the `bcs_site_staff` table. CLAUDE.md section "Admin Access — Dual Check" and rule 9 both require that staff/admin status be granted if EITHER: (1) the user exists in `bcs_site_staff`, OR (2) `profiles.role` is in `(admin, staff, owner, super_admin)`. The second check is entirely absent from `admin.html`.
**Impact:** A user with `profiles.role = 'super_admin'` who is not also in `bcs_site_staff` will be denied access and signed out. More importantly, the rule exists because depending on a single table means a misconfiguration in one table (accidental deletion from `bcs_site_staff`) fully locks out all admins. The dual check provides a recovery path. This is an explicit CLAUDE.md rule 9 violation.
**Fix:** Either (a) update `isStaffUser` in `supabase-member-access.js` to also check `profiles.role` so the dual check is enforced centrally, or (b) add a second check in `admin.html`'s init block: if `isStaffUser` returns false, query `profiles` where `id = uid AND role IN ('admin','staff','owner','super_admin')` and allow access if that query returns a row. Option (a) fixes it everywhere `isStaffUser` is used.

---

### [HIGH-001] 102 `overflow: hidden` violations across root HTML and pages/

**Files:** 15 root HTML files and 8 guide pages — full list below.
**Problem:** CLAUDE.md rule 8: "Never use `overflow: hidden` — use `overflow-x: clip` to avoid breaking position:sticky." A total of 102 instances of `overflow: hidden` or `overflow:hidden` exist in inline `<style>` blocks across HTML files. The largest concentrations are `dashboard.html` (28 instances), `index.html` (13), `signal-history.html` (6), `roadmap.html` (7), and `trading-journal.html` (7).

Instance counts per file:
- `dashboard.html` — 28
- `index.html` — 13
- `roadmap.html` — 7
- `signal-history.html` — 6
- `trading-journal.html` — 7
- `faq.html` — 4
- `contact.html` — 4
- `about.html` — 4
- `track-record.html` — 1
- `trade-planner.html` — 3
- `admin.html` — 2
- `login.html` — 2
- `reset-password.html` — 2
- `welcome-setup.html` — 1
- `maintenance.html` — 1
- `about/due-diligence.html` — 7
- `pages/guides/` (8 guide files) — 10

**Impact:** Any element with `position: sticky` that is a descendant of a container styled `overflow: hidden` will silently stop sticking. The same root-cause bug that prompted the original rule (sticky sidebar broken by `overflow: hidden`) is reproduced here across the entire HTML layer. `dashboard.html` is the highest-risk file: it has 28 instances and contains a sticky header/sidebar pattern. The guide pages risk is lower since they have no sticky elements, but the rule still applies.
**Fix:** In each file, batch-replace `overflow: hidden` with `overflow-x: clip` inside inline `<style>` blocks. For containers where full 2D clipping is intended (e.g., image crops, phone mockups in `about/due-diligence.html`), use `overflow: clip` instead (clips both axes, does not create a scroll container, so sticky descendants work). Do not blindly replace all — the `.faq-answer { max-height: 0; overflow: hidden }` pattern in `about/due-diligence.html` is a deliberate accordion collapse and must use `overflow: hidden` for the height-transition animation to work; replace with `overflow-x: clip` would break it. Review each occurrence before changing.

---

### [HIGH-002] `maintenance.html` has hardcoded footer HTML — not using `footer-component.js`

**File:** `/Users/hamza/BCS/maintenance.html:314–319`
**Problem:** CLAUDE.md: "Never hardcode nav or footer HTML — use the JS components." `maintenance.html` contains an inline `<div class="footer">` block with hardcoded copyright text and brand name instead of using `footer-component.js`. The page also has no `nav-placeholder` div or `nav-component.js` script.
**Impact:** Any footer content update (links, legal text, brand name) made in `footer-component.js` will not propagate to the maintenance page. This is low-frequency but is a clear rule violation. If the maintenance page is shown during outages, it may display stale or inconsistent branding.
**Fix:** The maintenance page is a special-case page (shown during full-site outages), so including `footer-component.js` may not be appropriate if the outage affects JS loading. If the hardcoded footer is intentional for resilience, document it as an explicit exception in `CLAUDE.md` under "Rules That Must Never Be Broken" rule 6. If it is not intentional, replace the hardcoded footer with `<script src="assets/js/footer-component.js"></script>` and add `<div id="nav-placeholder" data-nav-type="public"></div>` + its companion script.

---

### [HIGH-003] `track-record.html` listed as member page in CLAUDE.md but has no auth guard and uses `data-nav-type="public"`

**File:** `/Users/hamza/BCS/track-record.html:687`
**Problem:** CLAUDE.md file map places `track-record.html` under "Member (require auth + paid membership)". The page has no auth imports, no session check, no redirect logic, and uses `data-nav-type="public"`. The data it fetches (`bcs_signals` closed rows, `bcs_signals_marketing_stats` RPC) is also displayed on the public `index.html` homepage and the homepage links to `/track-record` as "our public track record."
**Impact:** There is no data exposure risk — the fetched data is publicly available. However, the CLAUDE.md file map is internally inconsistent: the page is classified as member-gated but is clearly designed and operates as a public page. This creates confusion when making future changes and risks a developer adding member-only data to `track-record.html` without realizing the page has no auth guard.
**Fix:** Either (a) add the auth guard pattern (`fetchMemberState` + `evaluateMemberStateAccess`) to align with CLAUDE.md's classification, or (b) move `track-record.html` from "Member" to "Root HTML (public/marketing)" in the CLAUDE.md file map. Option (b) matches the current implementation intent. Hamza should decide which is correct for the product; this requires no DB change.

---

## Investigated, Not Flagged

- **All 6 signal pages** (`pages/signals/`) — all have `nav-placeholder`, correct `data-nav-type="public"`, and no auth content. Not dead, not broken.
- **All 17 guide pages** (`pages/guides/`) — all have `nav-placeholder` with `data-nav-type="public"`. No hardcoded nav. `tsla-delivery-production.html` imports `ALPHA_VANTAGE_KEY` from `../../assets/js/config.js` (the `%%PLACEHOLDER%%` file) — not a real credential.
- **`dashboard.html` auth guard** — calls `ensureSession()` which redirects to `login.html` if no session. Invokes `member-onboarding` edge function for member state. Auth is present; the guard is not `requireMember()` by name but achieves the same result via `invokeMember('fetch_state')` which requires a valid JWT.
- **`trading-journal.html` auth guard** — imports `fetchMemberState` + `evaluateMemberStateAccess` from `supabase-auth-check.js` and redirects to `upgrade.html` if subscription is insufficient. Full member check present.
- **`signal-history.html` auth guard** — same pattern as trading-journal. `evaluateMemberStateAccess` called at line 3251, redirects to `upgrade.html` or `welcome-setup.html` on failure.
- **`trade-planner.html` auth guard** — same pattern. `evaluateMemberStateAccess` at line 1428. Full member check present.
- **`account.html` auth guard** — redirects to `login.html` if no session. Does not call `evaluateMemberStateAccess` for plan check, but `account.html` is logically accessible to any logged-in user regardless of plan; this is intentional.
- **`dd.html`** — pure meta-refresh redirect page to `about/due-diligence.html`. No nav needed. Not a violation.
- **`check-admin.html`** — no nav-placeholder, no nav-component. The page is a bare utility (shows current user's UID to enable self-provisioning into `bcs_site_staff`). Not linked from public nav. Shows error message to unauthenticated visitors. Not a member data exposure risk.
- **`reset-password.html`** — no `nav-placeholder`. The page is a standalone auth flow page (linked from Supabase auth email). Consistent with `login.html` style. Missing nav may be intentional for the minimal auth flow. No sensitive data exposed.
- **Real credentials scan** — no `eyJhbG...`, no Supabase anon keys, no service role keys found in any HTML file. All API key references are via `import ... from '../../assets/js/config.js'` (the placeholder file) or from `assets/js/config.js` (same). No raw credential strings detected.
- **Hardcoded `<nav>` elements** — zero instances. All navigation is injected by `nav-component.js`.
- **`FINNHUB_API` in `dashboard.html`** — imported from `./assets/js/config.js`. Confirmed placeholder pattern. Not a real credential.
- **`about/due-diligence.html`** — has `nav-placeholder` and `footer-component.js`. Overflow:hidden instances are image crop containers and a progress-bar pattern. Counted in HIGH-001 above.
- **`welcome-setup.html`** — uses `data-nav-type="minimal"`, which is a valid type handled by `nav-component.js`. Has a session check redirecting to `login.html` at line 420.
- **`maintenance.html` nav** — no nav-component, intentionally minimal. Flagged under HIGH-002 for footer only.
- **Pages/ nav-placeholder check** — all 23 files in `pages/` (guides + signals) confirmed to have `nav-placeholder`. Zero missing.

---

## Next Scan

Next scheduled section: `js` (Monday) — `assets/js/` utility and component files.
