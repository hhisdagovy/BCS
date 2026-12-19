/**
 * Evaluate member access from member-onboarding `fetch_state` payload
 * (same shape as dashboard member state).
 */
import { parseFunctionsHttpError } from '/src/lib/parse-functions-http-error.js';
import { unwrapMemberPayload } from '/src/lib/member-state-unwrap.js';

export async function fetchMemberState(supabase) {
    const { data: sess } = await supabase.auth.getSession();
    const session = sess?.session;
    if (!session?.access_token) return { session: null, state: null };

    const { data, error } = await supabase.functions.invoke('member-onboarding', {
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: { action: 'fetch_state' }
    });
    if (error) {
        const detail = await parseFunctionsHttpError(error);
        throw new Error(detail || 'Unable to load membership state.');
    }
    return { session, state: unwrapMemberPayload(data), user: session.user };
}

/** Public-site staff (admin.html, RLS staff policies). Dual check: bcs_site_staff OR profiles.role. */
export async function isStaffUser(supabase) {
    const { data: u } = await supabase.auth.getUser();
    const uid = u?.user?.id;
    if (!uid) return false;
    const { data: staffRow } = await supabase
        .from('bcs_site_staff')
        .select('user_id')
        .eq('user_id', uid)
        .maybeSingle();
    if (staffRow?.user_id) return true;
    const { data: profileRow } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', uid)
        .maybeSingle();
    return ['admin', 'staff', 'owner', 'super_admin'].includes(profileRow?.role);
}

/** CRM employee roles only — not general members. Matches crm auth gate. */
const CRM_STAFF_ROLES = new Set(['admin', 'sales', 'senior_rep', 'support']);

export async function isCrmStaffUser(supabase) {
    const { data: u } = await supabase.auth.getUser();
    const uid = u?.user?.id;
    if (!uid) return false;
    const { data, error } = await supabase
        .from('profiles')
        .select('role, active')
        .eq('id', uid)
        .maybeSingle();
    if (error || !data || data.active !== true) return false;
    const role = String(data.role ?? '')
        .trim()
        .toLowerCase()
        .replace(/-/g, '_');
    return CRM_STAFF_ROLES.has(role);
}

/** Site admin — staff row with is_admin = true. */
export async function isAdminUser(supabase) {
    const { data: u } = await supabase.auth.getUser();
    const uid = u?.user?.id;
    if (!uid) return false;
    const { data, error } = await supabase
        .from('bcs_site_staff')
        .select('is_admin')
        .eq('user_id', uid)
        .maybeSingle();
    if (error || !data?.is_admin) return false;
    return true;
}

const INACTIVE_ENTITLEMENT_STATUSES = new Set([
    'inactive',
    'revoked',
    'provisioning_failed',
    'canceled',
    'cancelled'
]);

export function isEntitlementBlocked(entitlementStatus) {
    return INACTIVE_ENTITLEMENT_STATUSES.has(String(entitlementStatus || '').toLowerCase());
}

function setupDone(state) {
    const v = state?.setupCompleted;
    if (v === true || v === 'true' || v === 1 || v === '1') return true;
    const p = state?.profile || {};
    return p.setupCompleted === true || p.setupCompleted === 'true';
}

/**
 * Member access rules from `member-onboarding` state (replaces legacy Firebase profile checks).
 */
export function evaluateMemberStateAccess(state, options = {}) {
    const profile = state?.profile || {};
    const plan = String(state?.plan || '').toLowerCase();
    const entitlementStatus = String(state?.entitlementStatus || '').toLowerCase();
    const allowedTicker = String(state?.allowedTicker || '').toUpperCase();
    const pendingTickerSelection = Boolean(state?.pendingTickerSelection);
    const ent = state?.entitlement;

    const hasEntitlementRow = ent != null && typeof ent === 'object' && Object.keys(ent).length > 0;

    if (!hasEntitlementRow && !plan && !pendingTickerSelection) {
        return {
            status: 'account_issue',
            code: 'account_issue',
            profile: { ...profile, plan, allowedTicker, entitlementStatus },
            message: ''
        };
    }

    if (options.requireSetup && !setupDone(state)) {
        return {
            status: 'setup_incomplete',
            code: 'setup_incomplete',
            profile: { ...profile, plan, allowedTicker, entitlementStatus },
            message: ''
        };
    }

    if (entitlementStatus === 'pending_channel_selection' || pendingTickerSelection) {
        return {
            status: 'pending_channel_selection',
            code: 'pending_channel_selection',
            profile: { ...profile, plan, allowedTicker, entitlementStatus },
            message: ''
        };
    }

    if (isEntitlementBlocked(entitlementStatus)) {
        return {
            status: 'inactive',
            code: 'inactive',
            profile: { ...profile, plan, allowedTicker, entitlementStatus },
            message: ''
        };
    }

    // 'bundle' gates the member tools (journal, planner, desk). Oculus
    // includes everything in Signum, so it passes the same gate.
    if (options.planType === 'bundle' && !['bundle', 'full', 'oculus'].includes(plan)) {
        return {
            status: 'plan_mismatch',
            code: 'plan_mismatch',
            profile: { ...profile, plan, allowedTicker, entitlementStatus },
            message: ''
        };
    }

    if (options.planType === 'ticker') {
        const requested = String(options.ticker || '').trim().toUpperCase();
        if (!requested) {
            return {
                status: 'account_issue',
                code: 'account_issue',
                profile: { ...profile, plan, allowedTicker, entitlementStatus },
                message: ''
            };
        }
        const can =
            ['bundle', 'full', 'oculus'].includes(plan) || (plan === 'single' && allowedTicker === requested);
        if (!can) {
            return {
                status: 'plan_mismatch',
                code: 'plan_mismatch',
                profile: { ...profile, plan, allowedTicker, entitlementStatus },
                message: ''
            };
        }
    }

    return {
        status: 'ok',
        code: 'ok',
        profile: { ...profile, plan, allowedTicker, entitlementStatus, isAdmin: false },
        message: ''
    };
}
