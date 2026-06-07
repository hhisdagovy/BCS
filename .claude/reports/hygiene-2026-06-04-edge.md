# Code Hygiene Report — edge — 2026-06-04

**Section scanned:** `supabase/functions/` — all edge functions and shared utilities
**Files read:** 11 (9 index.ts + _shared/cors.ts + _shared/stripe.ts + _shared/crm-email.ts)
**Scanned at:** 23:02 UTC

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

### [HIGH-001] admin-create-employee uses single-path admin check, violating CLAUDE.md rule 9

**File:** `supabase/functions/admin-create-employee/index.ts:46-64`

**Problem:** The `assertActiveCrmAdmin` function only checks `profiles.role === 'admin' && active === true`. It does not check the `bcs_site_staff` table and does not allow `staff`, `owner`, `super_admin`, or `superadmin` roles. This violates CLAUDE.md rule 9 ("Never gate admin logic on one auth path alone — always enforce the dual check") and the Admin Access spec: "Staff/admin status is granted if EITHER condition is true: (1) User exists in `bcs_site_staff` table OR (2) `profiles.role` in (admin, staff, owner, super_admin)."

**Impact:** A user with `profiles.role = 'super_admin'` or `profiles.role = 'owner'` cannot create CRM employees. A user in `bcs_site_staff` who is not marked as `role = 'admin'` in profiles cannot create CRM employees. The single-path check violates the defense-in-depth pattern used by all other admin edge functions.

**Fix:** Expand `assertActiveCrmAdmin` to match the dual-check pattern used by `assertSiteStaff` in `admin-create-member/index.ts`:
1. Check `bcs_site_staff` table first — if found, grant access (no `active` requirement for site staff)
2. Otherwise check `profiles` table for `role in (admin, staff, owner, super_admin, superadmin)` AND `active === true`
3. Throw if neither path passes

```ts
async function assertActiveCrmAdmin(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
) {
  // Dual check per CLAUDE.md rule 9
  const { data: staffRow, error: staffError } = await supabaseAdmin
    .from("bcs_site_staff")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!staffError && staffRow?.user_id) return;

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("role, active")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || "Unable to verify CRM admin access.");
  }

  const role = String(data?.role || "").trim().toLowerCase();
  if (!["admin", "staff", "owner", "super_admin", "superadmin"].includes(role) || data?.active !== true) {
    throw new Error("Forbidden: active CRM admin only.");
  }
}
```

---

### [HIGH-002] refreshEmailThreadSummary duplicated (~85 lines) in crm-send-email and crm-sync-email

**File:** `supabase/functions/crm-send-email/index.ts:421-507` AND `supabase/functions/crm-sync-email/index.ts:1106-1191`

**Problem:** `refreshEmailThreadSummary` is a ~85-line function that fetches all messages for a thread, builds participant maps and folder presence sets, counts unread messages, and updates the `email_threads` row. The function is defined twice, once in each file, with nearly identical logic. The only minor difference is the fallback value for `last_message_direction` (`'outgoing'` in crm-send-email vs `'incoming'` in crm-sync-email) — this is the only behavioral difference in otherwise identical 85+ line blocks.

**Impact:** Any bug fix or behavior change to thread summary calculation must be applied in both files. One has already drifted slightly (different direction default). This will drift further over time. The `_shared/crm-email.ts` file already has established patterns and utilities; this function belongs there.

**Fix:** Extract `refreshEmailThreadSummary` (with an optional `defaultDirection` parameter defaulting to `'outgoing'`) into `_shared/crm-email.ts`, export it, and import it in both function files. Requires manual `supabase functions deploy crm-send-email` and `supabase functions deploy crm-sync-email` after code change.

**Note:** Because this touches two deployed edge functions and has a subtle behavioral difference to reconcile, flagging for manual review before fixing. The code change is straightforward but deployment is manual per BCS policy.

---

## Investigated, Not Flagged

- **All credentials** — Every secret reference uses `Deno.env.get('...')` or goes through `requireEnv()`. No hardcoded API keys, JWT secrets, or Supabase service role keys in any file. `%%PLACEHOLDER%%` tokens not applicable in edge functions (not built by GitHub Actions).
- **CORS preflight** — All functions handle OPTIONS correctly: `admin-create-member`, `admin-delete-member`, `admin-create-employee` use the explicit `if (request.method === "OPTIONS") return new Response(null, {204})` pattern; CRM functions (`crm-save-mailbox`, `crm-save-profile-preferences`, `crm-send-email`, `crm-sync-email`) use `handleOptionsRequest()` from `_shared/crm-email.ts:98-104`; `stripe-checkout-fulfillment` uses its inline `jsonResponse` with CORS headers.
- **JWT auth on all member-data functions** — `admin-create-member`, `admin-delete-member`, and `admin-create-employee` all validate the bearer token via `jwtClient.auth.getUser(token)` before any data mutation. CRM functions use `requireAuthenticatedProfile()` from shared. `stripe-checkout-fulfillment` authenticates via `stripe.webhooks.constructEventAsync()` with the webhook secret (correct for a Stripe webhook, no user JWT needed).
- **Admin dual check on admin-create-member** — `assertSiteStaff()` correctly checks bcs_site_staff table OR profiles.role in (admin, staff, owner, super_admin, superadmin). Not flagged.
- **Admin dual check on admin-delete-member** — Same `assertSiteStaff()` function. Not flagged.
- **Error handling** — All 9 functions have an outer `try/catch` with proper JSON error response. `stripe-checkout-fulfillment` has a best-effort nested catch in the error handler.
- **_shared/ exports usage** — All exports in `_shared/cors.ts` (corsHeaders, mergeCors) are imported by admin functions. All exports in `_shared/stripe.ts` (ENTITLEMENT_STATUS, PRODUCT_KEYS, normalizeEmail, normalizeTicker, deriveProductKey, mapEntitlements) are used by `stripe-checkout-fulfillment`. `_shared/crm-email.ts` exports are used across the four CRM functions. No dead exports confirmed.
- **member-onboarding auth** — JWT validated via `getValidatedUserWithFreshMetadata()` which calls `jwtClient.auth.getUser(token)`. Not an admin function so dual check doesn't apply.
- **stripe-checkout-fulfillment no browser-auth** — This is a server-to-server Stripe webhook. No user JWT; uses webhook signature verification. Correct design.

---

## Status of Known Issues

*Not applicable — this is an edge functions scan, not a backend scan.*

---

## Next Scan

Next scheduled section: `html` (root HTML + pages/) on Friday 2026-06-05.
