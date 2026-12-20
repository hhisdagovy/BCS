/**
 * The one TypeScript copy of the staff check. It mirrors
 * public.bcs_is_staff_user() in SQL and _supabase_staff_from_token in
 * backend/routes/auth.py, and all three say the same thing:
 *
 *   A profiles row with active = false ends the question. Deactivating
 *   somebody has to revoke everything, including a bcs_site_staff row
 *   nobody remembered to delete. Otherwise staff means a bcs_site_staff
 *   row, or an active profiles row with a staff role.
 *
 * A site-staff user with no profiles row at all still passes. The site
 * table was built for people outside the CRM, and requiring a profile
 * would lock that person out for not being in a system they never joined.
 *
 * Before December 19th, 2026 every admin function carried its own copy
 * of this and most of them checked role alone, so a departed employee
 * kept editing plans and deleting members while their login worked.
 */

export const STAFF_ROLES = ["admin", "staff", "owner", "super_admin", "superadmin"];

/** Pure decision, so the tests can prove it without a database.
 *  profile is null when the user has no CRM row. */
export function staffDecision(
  profile: { role?: unknown; active?: unknown } | null,
  hasSiteStaffRow: boolean,
): boolean {
  if (profile && profile.active !== true) return false;
  if (hasSiteStaffRow) return true;
  const role = String(profile?.role ?? "").trim().toLowerCase();
  return STAFF_ROLES.includes(role);
}

// deno-lint-ignore no-explicit-any
export async function isSiteStaff(supabaseAdmin: any, userId: string): Promise<boolean> {
  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles")
    .select("role, active")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) return false;

  const { data: staffRow, error: staffError } = await supabaseAdmin
    .from("bcs_site_staff")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  return staffDecision(profile ?? null, !staffError && Boolean(staffRow?.user_id));
}

export async function assertSiteStaff(
  // deno-lint-ignore no-explicit-any
  supabaseAdmin: any,
  userId: string,
  message = "Forbidden: admin or site staff only.",
): Promise<void> {
  if (!(await isSiteStaff(supabaseAdmin, userId))) {
    throw new Error(message);
  }
}

/** Constant-time string compare for bearer secrets. Length still leaks,
 *  which is fine; the contents don't, one character at a time. */
export function constantTimeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(String(a ?? ""));
  const right = new TextEncoder().encode(String(b ?? ""));
  if (left.length !== right.length || left.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
