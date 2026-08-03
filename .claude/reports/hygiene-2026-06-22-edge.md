# Code Hygiene Report — edge — 2026-06-22

**Section scanned:** `supabase/functions/` — all edge functions and shared utilities
**Files read:** 13 (11 index.ts + _shared/cors.ts + _shared/crm-email.ts + _shared/stripe.ts)
**Previous report:** `hygiene-2026-06-04-edge.md` (2x HIGH — both resolved in main as of 2026-06-04)
**Scanned at:** 2026-06-22

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 0 |
| MEDIUM   | 1 |
| **Total**| 1 |

---

## Carried-Over Issues (Previous Cycle)

| Issue ID | Original Report | Status in Code |
|----------|----------------|----------------|
| HIGH-001 | hygiene-2026-06-04-edge.md | RESOLVED — admin-create-employee now uses dual admin check (bcs_site_staff OR profiles.role) |
| HIGH-002 | hygiene-2026-06-04-edge.md | RESOLVED — refreshEmailThreadSummary extracted to _shared/crm-email.ts:1503; both crm-send-email and crm-sync-email import from _shared |

---

## Issues

### [MEDIUM-001] pipeline-only edge functions accept calls from any valid JWT (anon key sufficient)

**Files:**
- `supabase/functions/platform-snapshot/index.ts` (full file, 0 auth references in function body)
- `supabase/functions/hygiene-notify/index.ts` (only auth reference is the CORS header list)

**Problem:** Both functions are documented as internal pipeline tools ("Service-role write only — no user auth. Called by the hygiene pipeline." / "Called by the BCS hygiene pipeline. No user auth required."). Neither validates the caller's identity beyond the Supabase gateway's default JWT check, which only verifies that the token is a valid Supabase JWT — including the public anon key.

The anon key is publicly accessible from the deployed site's built JS (src/lib/supabase-browser.js, built output). Any visitor who extracts it can call these functions directly.

**Concrete impact:**
- `platform-snapshot` creates a service-role Supabase client internally and uses it to bypass RLS and write to `platform_snapshots` and `agent_runs`. A caller with only the anon key triggers service-role DB writes, inserting fake hygiene scores and corrupting the agents dashboard.
- `hygiene-notify` sends email to `hamzahanifi20@gmail.com` (the founder). A caller can trigger repeated digest emails with arbitrary counts and PR URLs.

**Fix (manual — auth guard modification, Hamza reviews):**
Add a bearer token check at the start of each handler. The hygiene pipeline already sends the service role key as the bearer token, so no pipeline change is needed:

```ts
// At the top of each handler, before any other logic:
const authHeader = req.headers.get('Authorization')
const bearerToken = authHeader?.replace('Bearer ', '').trim() ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
if (!serviceKey || bearerToken !== serviceKey) {
  return jsonResponse({ error: 'Forbidden.' }, 403)
}
```

After making the change: `supabase functions deploy platform-snapshot` and `supabase functions deploy hygiene-notify` (manual per BCS policy).

**Why not CRITICAL:** No user data is exposed, and `platform_snapshots`/`agent_runs` are internal staff tools. No destructive operations (no DELETE, no member data mutation). Classified MEDIUM because the functions deviate from their stated "service-role only" contract in a way that risks dashboard data integrity.

---

## Investigated, Not Flagged

- **overflow:hidden in email templates** — `hygiene-notify/index.ts:202` and `_shared/crm-email.ts:956,1003` contain `overflow:hidden` inside HTML email template strings. CLAUDE.md rule 8 applies to web page CSS (the rule exists because overflow:hidden breaks position:sticky in browsers). Email templates use table-based layout; overflow:hidden is correct there. Not flagged.
- **jsonResponse defined locally in 7 functions** — Each local definition is ~5 lines. The 20-line duplication threshold is not met. CRM functions already use the shared jsonResponse from _shared/crm-email.ts:86; admin and pipeline functions define their own. Below threshold, not flagged.
- **No hardcoded credentials** — All secret references use Deno.env.get(). No API keys, JWT secrets, or service role keys committed in any function file.
- **CORS preflight** — All functions handle OPTIONS correctly (inline return new Response(null, {204}) or via handleOptionsRequest()).
- **JWT auth on admin/member-data functions** — admin-create-member, admin-delete-member, admin-create-employee, and all CRM functions validate the bearer token via jwtClient.auth.getUser(token) or requireAuthenticatedProfile() before any mutation.
- **Admin dual check** — admin-create-employee/index.ts (assertActiveCrmAdmin) and admin-create-member/index.ts (assertSiteStaff) both check bcs_site_staff table OR profiles.role in (admin, staff, owner, super_admin, superadmin). Verified present.
- **stripe-checkout-fulfillment auth** — Uses stripe.webhooks.constructEventAsync() with the webhook secret. Correct for a server-to-server Stripe webhook.
- **_shared exports usage** — All exports in cors.ts, stripe.ts, and crm-email.ts are used by at least one function. No dead exports confirmed.
- **member-onboarding** — JWT validated via getValidatedUserWithFreshMetadata(). Not an admin function; dual check not required.
- **hygiene-notify and platform-snapshot** — New since the 2026-06-04 scan (added 2026-06-08). Otherwise clean except for MEDIUM-001 above.

---

## Next Scan

Next section: `auth-js` (assets/js/supabase-auth-check.js + supabase-member-access.js).
