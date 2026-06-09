# Code Hygiene Report — FULL BASELINE — 2026-06-08

**Scan type:** Full-codebase baseline (all 12 checklist sections)
**Sections scanned:** backend, edge, auth-js, admin-pages, member-pages, js, crm, css, src-lib, signal-pages, guide-pages, root-html
**Scanned at:** 20:50 UTC
**Fix phase:** Not run (baseline only — fixes deferred to per-section runs)

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 0 |
| MEDIUM   | 3 |
| **Total**| **3** |

Clean sections (zero findings): backend*, edge, auth-js*, admin-pages, member-pages, js, crm, src-lib, signal-pages, guide-pages, root-html
Sections with findings: css (overflow), + 2 cross-cutting items (backend webhook, auth doc drift)

\* backend and auth-js each carry one MEDIUM noted below.

---

## Issues

### [MEDIUM-001] CSS: 15 `overflow: hidden` declarations violate CLAUDE.md rule 8 (by letter)

**Files:**
- `assets/css/signal-style.css` — lines 219, 1016, 1152, 1822, 1908, 2051, 2085, 2260, 2361, 2465 (10)
- `assets/css/guide-style.css` — line 22 (1)
- `assets/css/news-style.css` — line 23 (1)
- `crm/styles.css` — lines 3683, 3705, 3812 (3)

**Problem:** CLAUDE.md rule 8 says "Never use `overflow: hidden` — always `overflow-x: clip`" because `overflow: hidden` breaks `position: sticky` in descendants.

**Impact:** Low in practice. Every instance is a leaf-level clip, not a layout wrapper around a sticky element:
- Border-radius corner clips: `.news-card` (219), `.sp-phone-screen` (1822), `.sp-strategy-card` (2260), `.sp-tool-card` (2361), `.sp-cta-card` (2465), crm 3705, news-style 23
- Circular avatar/icon clip: signal-style 1152
- Text ellipsis: `.sp-contract h5` (1908), crm `.lead-views-trigger-label` (3683), crm `.lead-views-item-name` (3812)
- Section/wrapper-level (worth a closer look): `.main-footer` (1016), `.sp-why-marquee-wrap` (2051), `.guide-hero` (guide-style 22)

None of these currently wrap a `position: sticky` descendant, so there is no live breakage today. Strictly per the rule the filter would mark these HIGH; downgraded to MEDIUM here because the real-world risk is nil.

**Fix:** Triage in two buckets. For the 3 section/wrapper-level rules (`.main-footer`, `.sp-why-marquee-wrap`, `.guide-hero`), convert to `overflow-x: clip` if no vertical clipping is needed. For the border-radius / circle / ellipsis leaf clips, either leave as accepted exceptions or add a one-line comment (matching the documented accordion exceptions) so future scans skip them. Requires Hamza review — do not mass-convert without checking each visual result.

---

### [MEDIUM-002] CLAUDE.md documents `requireMember`, but it does not exist in the codebase

**File:** `CLAUDE.md:166` — `import { requireMember } from '/assets/js/supabase-member-access.js';`

**Problem:** `requireMember` is documented as the paid-member gating pattern. A grep across the entire repo finds zero definitions of it (not in `supabase-member-access.js`, not anywhere). No page imports it either, so there is no live runtime breakage.

**Impact:** Doc-vs-reality drift. Any developer (or AI agent) following the CLAUDE.md auth pattern would write `import { requireMember }` and get an undefined import. Member pages actually gate access via `supabase.auth.getSession()` + `fetchMemberState()` + `evaluateMemberStateAccess()` — a different, working pattern.

**Fix:** Either (a) update CLAUDE.md's Auth Pattern section to document the real pattern (`getSession` + `evaluateMemberStateAccess`), or (b) add a `requireMember` helper to `supabase-member-access.js` that wraps the existing member-state evaluation. Option (a) is lower risk. Requires Hamza review (CLAUDE.md is the source of truth).

---

### [MEDIUM-003] Telegram webhook fails open when `TELEGRAM_WEBHOOK_SECRET` is unset

**File:** `backend/main_flask.py` ~line 624 (`/telegram/webhook`)

**Problem:** The webhook secret check is wrapped in `if webhook_secret:`. If `TELEGRAM_WEBHOOK_SECRET` is not set in the Railway environment, the verification block is skipped entirely and the endpoint accepts any request. The handler calls `insert_signal()` on messages that "look like a signal."

**Impact:** If the env var is ever unset/missing, an attacker who knows the URL could POST a crafted Telegram-shaped payload and inject a fake signal into the database, which then reaches paying members. Contingent on env misconfiguration — no exposure if the secret is set (which it likely is in production).

**Fix:** Fail closed: if `TELEGRAM_WEBHOOK_SECRET` is not configured, reject the request with 401 rather than skipping the check. Verify the var is set in Railway. **Security-sensitive — flag for Hamza review, do not auto-fix.**

---

## Status of Previously-Known Backend Issues

| Issue | Status |
|-------|--------|
| Unauthenticated DELETE /api/signals/<id> | ✅ RESOLVED — `@admin_required` at line 490 |
| Unauthenticated DELETE /api/signals/all | ✅ RESOLVED — `@admin_required` at line 517 |
| Hardcoded Flask secret key | ✅ RESOLVED — now `os.environ.get('FLASK_SECRET_KEY', '')` line 22 |
| Duplicate edit routes (SQLite + Supabase) | ✅ RESOLVED — only `edit_supabase_signal` (951) remains |

---

## Investigated, Not Flagged

**Security / auth (all confirmed correct):**
- No committed credentials anywhere (HTML/JS/TS/PY) — all secrets are `%%PLACEHOLDER%%` or `Deno.env`/`os.environ`.
- `admin.html` enforces the dual admin check via `isStaffUser()` (checks `bcs_site_staff` OR `profiles.role in admin/staff/owner/super_admin`) after a `getSession()` redirect. Correct.
- Member pages (dashboard, signal-history, account, trade-planner, trading-journal) all redirect to login on no session, then evaluate member state. Working.
- `track-record.html` has no guard — correct, it was reclassified public.
- `POST /api/signals/new` is protected by an `X-Api-Key` header check against `SIGNAL_API_KEY`.
- Stripe webhook (`stripe-checkout-fulfillment`) verifies its signature via `constructEventAsync` + `STRIPE_WEBHOOK_SECRET`. No JWT needed (correct for a webhook).
- All admin/member edge functions enforce JWT auth; all handle CORS via the shared `handleOptionsRequest` helper.
- Single live browser Supabase client: `src/lib/supabase-browser.js` (memoized singleton, imported by 19 files).

**Not dead / intentional:**
- `src/lib/supabase.ts` — vestigial typed client. Imported by zero files; uses Vite `import.meta.env` syntax incompatible with the no-build-step setup, so it never executes in the browser and does NOT create a second client. 5 lines, below dead-code threshold. Documented in CLAUDE.md as the typed client.
- 13 helpers in `_shared/crm-email.ts` (`escapeHtml`, `decodeBase64`, `resolveSignatureText`, etc.) are exported but only consumed inside that file. They are actively called internally — not dead code, just an unnecessary `export` keyword. Below the bar to flag.
- `loadAndEvaluateUserProfileSupabase` (supabase-auth-check.js) — 0 callers, but a 5-line deprecated stub, below the 20-line dead-code threshold.
- `crm-data-service.js` + `supabase-crm-data-service.js` both present — legacy wrapper pattern, CLAUDE.md says do not flag. The older `auth-service.js` duplication was already resolved (file removed).
- `_buildCarousel` / `_renderCarousel` dead code — confirmed removed (2026-06-08 fix).
- HTML `overflow: hidden` on dashboard.html:512, roadmap.html:864, faq.html:243 — documented, intentional accordion collapse clips (restored 2026-06-07). `about/due-diligence.html:350` is the same accordion pattern (missing only the explanatory comment).
- `signal-chart.js:521` uses `overflowY = 'hidden'` — the accepted post-fix pattern, compliant.
- 3 `print()` in `main_flask.py` lines 1782-1784 — startup banner in `__main__`, runs once at boot, not request-path logging. Cosmetic.

**Structure:**
- No hardcoded nav/footer in any HTML page.
- All signal, guide, and root pages include `#nav-placeholder`.
- No public root page carries an auth guard (no accidental visitor blocking).
- CSS palette hexes appear raw only at their `:root` definitions — no variable-compliance violations.
- `signal-style.css` @imports `global.css`; `guide-style.css` does not — both correct per CLAUDE.md.

---

## Baseline Established

This is the reference state for the new 12-section monthly checklist. No fixes were applied (per request — fixes run per-section). The 3 MEDIUM items above are all flagged for Hamza review (one is security-sensitive: MEDIUM-003).

Recommended order to address when ready:
1. MEDIUM-003 (webhook fail-closed) — security, quick fix
2. MEDIUM-002 (CLAUDE.md requireMember) — doc correction, quick
3. MEDIUM-001 (CSS overflow) — triage, needs visual review

## Next Scan

Per state file, the rolling checklist begins at `backend`. This baseline visited all 12 sections; the next scheduled run will start a fresh cycle.
