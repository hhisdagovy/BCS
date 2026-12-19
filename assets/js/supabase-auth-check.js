// Member-site auth helpers (Supabase)
// Root-absolute URLs so imports work from any page URL (trailing slashes, rewrites).
import {
    getSupabase,
    getSupabaseRememberPreference,
    clearSupabaseAuthStorage
} from '/src/lib/supabase-browser.js';
import {
    fetchMemberState,
    evaluateMemberStateAccess,
    isEntitlementBlocked,
    isStaffUser
} from '/assets/js/supabase-member-access.js';
import {
    hostnameClass,
    readMemberHint,
    writeMemberHint,
    resolveAuthPage,
    resolveSignedInDestination,
    resolveLogoutDestination
} from '/assets/js/member-origin.js';

export {
    hostnameClass,
    readMemberHint,
    writeMemberHint,
    resolveAuthPage,
    resolveSignedInDestination,
    resolveLogoutDestination,
    safeLoginNext
} from '/assets/js/member-origin.js';

/* A confirmed session refreshes the hint the public nav reads. The write
   only happens when the hint does not already say 1, so member pages do
   not rewrite the same cookie on every load. Remember-me decides how
   long a 1 lives, and member-origin.js owns that rule. */
export function refreshMemberHint() {
    if (readMemberHint() === '1') return;
    writeMemberHint('1', { remember: getSupabaseRememberPreference() });
}

export const ACCOUNT_ISSUE_REASON = 'account_issue';
export const INACTIVE_ACCOUNT_REASON = 'inactive';

export function buildAuthStatusUrl(path, reason, extraParams = {}) {
    if (typeof window === 'undefined') {
        return path;
    }
    const url = new URL(resolveAuthPage(path), window.location.href);
    if (reason) url.searchParams.set('reason', reason);
    Object.entries(extraParams).forEach(([key, value]) => {
        if (value != null && value !== '') url.searchParams.set(key, String(value));
    });
    // A resolved auth page can sit on the dashboard origin. Dropping the
    // origin here would send the member back to a login that no longer
    // owns their session.
    return url.origin === window.location.origin
        ? url.pathname + url.search + url.hash
        : url.href;
}

export function getPageId() {
    const path = (typeof window !== 'undefined' && window.location.pathname) || '';
    return path.replace(/^\//, '').replace(/\.html$/, '') || 'index';
}

export async function checkPageMaintenance(pageId, maintenancePath, isAdmin) {
    if (isAdmin) return false;
    try {
        const supabase = await getSupabase();
        const { data, error } = await supabase
            .from('bcs_site_documents')
            .select('data')
            .eq('id', 'site')
            .maybeSingle();
        if (error || !data?.data) return false;
        const doc = data.data;

        if (doc.maintenanceMode) {
            window.location.href = resolveAuthPage(maintenancePath);
            return true;
        }

        const pages = doc.maintenancePages || {};
        const pageEntry = pages[pageId];
        if (pageEntry && pageEntry.enabled) {
            const resolved = resolveAuthPage(maintenancePath);
            const sep = resolved.indexOf('?') >= 0 ? '&' : '?';
            window.location.href = resolved + sep + 'page=' + encodeURIComponent(pageId);
            return true;
        }
    } catch (e) {
        console.warn('checkPageMaintenance:', e?.message || e);
    }
    return false;
}

export function requireAuth(redirectPath) {
    const target = redirectPath || 'login.html';
    const run = async () => {
        const supabase = await getSupabase();
        const { data } = await supabase.auth.getSession();
        if (!data?.session) {
            redirectToLogin(target);
            return;
        }
        refreshMemberHint();
    };
    run();
    window.addEventListener('pageshow', (e) => {
        if (e.persisted) run();
    });
}

/**
 * Clear legacy nav flags.
 * @param {{ all?: boolean }} [opts]
 *   all=true (default): clear localStorage + sessionStorage flags.
 *   all=false: only this tab's sessionStorage flags (tab-local logout).
 */
export function clearLegacyLoginFlags(opts) {
    const clearLocal = !opts || opts.all !== false;
    try {
        sessionStorage.removeItem('bluechip_logged_in');
        sessionStorage.removeItem('bluechip_user_email');
        if (clearLocal) {
            localStorage.removeItem('bluechip_logged_in');
            localStorage.removeItem('bluechip_user_email');
            localStorage.removeItem('bluechip_is_admin');
        }
    } catch (_) {}
}

/** Go to login and drop stale member-nav flags so chrome matches auth state. */
export function redirectToLogin(loginPath) {
    clearLegacyLoginFlags({ all: true });
    // No session only proves something on the origin that owns sessions.
    // On bcs.ad it is the expected state, so it must not erase a hint the
    // dashboard wrote a minute ago.
    if (hostnameClass(window.location.hostname) === 'dashboard') writeMemberHint('0');
    const target = resolveAuthPage(loginPath || 'login.html');
    const sep = target.indexOf('?') >= 0 ? '&' : '?';
    const back = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
    window.location.href = target + sep + 'reason=session&next=' + back;
}

/**
 * User-initiated logout.
 * Uses scope:'local' so signing out of production does not revoke the refresh
 * token used by localhost (or another browser). Default Supabase signOut is
 * global and kills every session for the user.
 *
 * @param {string} [loginPath]
 * @param {{ scope?: 'local'|'global'|'others' }} [options]
 */
export async function performSupabaseLogout(loginPath, options) {
    const scope = (options && options.scope) || 'local';
    const remember = getSupabaseRememberPreference();
    try {
        const supabase = await getSupabase();
        await supabase.auth.signOut({ scope: scope });
    } catch (e) {
        console.error('Logout error:', e);
    }
    // Belt-and-suspenders: custom storage adapter may leave keys when scope is local.
    try {
        clearSupabaseAuthStorage({ all: remember || scope === 'global' });
    } catch (_) {}
    // Remember-off: only drop this tab's flags so another tab's remembered chrome stays.
    clearLegacyLoginFlags({ all: remember || scope === 'global' });
    // An explicit sign-out says 0 on every bcs.ad origin, before the
    // redirect, so the homepage that loads next already tells the truth.
    writeMemberHint('0');
    window.location.replace(resolveLogoutDestination(loginPath || 'index.html'));
}

export async function redirectToAccountIssue(loginPath) {
    // Forced security path: revoke every session for this user.
    await performSupabaseLogout(
        buildAuthStatusUrl(loginPath || 'login.html', ACCOUNT_ISSUE_REASON),
        { scope: 'global' }
    );
}

export async function redirectToInactiveAccount(loginPath) {
    await performSupabaseLogout(
        buildAuthStatusUrl(loginPath || 'login.html', INACTIVE_ACCOUNT_REASON),
        { scope: 'global' }
    );
}

export async function sessionHasActiveMembership(supabase) {
    try {
        if (await isStaffUser(supabase)) return true;
        const { state } = await fetchMemberState(supabase);
        return !isEntitlementBlocked(state?.entitlementStatus);
    } catch (_) {
        return true;
    }
}

export function redirectIfLoggedIn(destination, options) {
    const dest = destination || 'dashboard.html';
    const run = async () => {
        const supabase = await getSupabase();
        const { data } = await supabase.auth.getSession();
        if (!data?.session) {
            // Session gone but legacy flags may still paint the member nav on login.
            let hadLegacyFlags = false;
            try {
                hadLegacyFlags = !!(
                    localStorage.getItem('bluechip_logged_in') ||
                    sessionStorage.getItem('bluechip_logged_in')
                );
            } catch (_) {}
            clearLegacyLoginFlags();
            if (hostnameClass(window.location.hostname) === 'dashboard') writeMemberHint('0');
            // Nav already injected from stale flags — one soft reload rebuilds public chrome.
            if (
                hadLegacyFlags &&
                typeof window !== 'undefined' &&
                /login/i.test(window.location.pathname || '') &&
                !window.__bcsClearedStaleLoginNav
            ) {
                window.__bcsClearedStaleLoginNav = true;
                window.location.replace(
                    window.location.pathname + window.location.search + window.location.hash
                );
            }
            return;
        }
        if (!(await sessionHasActiveMembership(supabase))) {
            await redirectToInactiveAccount('login.html');
            return;
        }
        refreshMemberHint();
        if (options && typeof options.beforeRedirect === 'function') options.beforeRedirect();
        window.location.href = resolveSignedInDestination(dest);
    };
    run();
    window.addEventListener('pageshow', (e) => {
        if (e.persisted) run();
    });
}

/**
 * @param {'bundle'|'ticker'} planType
 * @param {string|null} ticker
 */
// Reveals page content hidden by the synchronous auth gate in guide-page <head>
// (html.bcs-auth-pending body{visibility:hidden}). No-op on pages without the gate.
// Called only once access is fully granted; redirect paths leave content hidden and
// navigate away, so member content never paints for a non-member.
function revealAuthGate() {
    refreshMemberHint();
    document.documentElement.classList.remove('bcs-auth-pending');
}

export function requirePlan(planType, ticker, loginPath, upgradePath, pageId) {
    const _login = () => {
        redirectToLogin(loginPath || '../../login.html');
    };
    const _upgrade = () => {
        window.location.href = resolveAuthPage(upgradePath || '../../upgrade.html');
    };
    const _welcome = () => {
        window.location.href = resolveAuthPage('welcome-setup.html');
    };

    const _pageId = pageId != null ? pageId : getPageId();
    const _maintenancePath = resolveAuthPage('maintenance.html');

    const _check = async () => {
        const supabase = await getSupabase();
        const { data: sess } = await supabase.auth.getSession();
        if (!sess?.session) {
            _login();
            return;
        }

        let staff = false;
        try {
            staff = await isStaffUser(supabase);
        } catch (_) {}

        if (staff) {
            if (await checkPageMaintenance(_pageId, _maintenancePath, true)) return;
            revealAuthGate();
            return;
        }

        let state;
        try {
            const res = await fetchMemberState(supabase);
            state = res.state;
        } catch (err) {
            console.error('requirePlan fetch error:', err);
            _login();
            return;
        }

        const access = evaluateMemberStateAccess(state, {
            requireSetup: true,
            planType,
            ticker
        });

        if (access.status === 'missing_profile' || access.status === 'account_issue') {
            await redirectToAccountIssue(loginPath || '../../login.html');
            return;
        }
        if (access.status === 'setup_incomplete') {
            _welcome();
            return;
        }
        if (access.status === 'pending_channel_selection') {
            _welcome();
            return;
        }
        if (access.status === 'inactive') {
            await redirectToInactiveAccount(loginPath || '../../login.html');
            return;
        }
        if (access.status === 'plan_mismatch') {
            _upgrade();
            return;
        }

        if (await checkPageMaintenance(_pageId, _maintenancePath, false)) return;
        revealAuthGate();
    };

    _check();
    window.addEventListener('pageshow', (e) => {
        if (e.persisted) _check();
    });
}

export function updateAuthButton(loginPath) {
    const run = async () => {
        const supabase = await getSupabase();
        const { data } = await supabase.auth.getSession();
        const authChip = document.querySelector('.nav-auth-chip');
        if (data?.session && authChip) {
            authChip.removeAttribute('href');
            authChip.innerHTML = '<span>Logout</span>';
            authChip.onclick = function (e) {
                e.preventDefault();
                performSupabaseLogout(loginPath);
                return false;
            };
        }
    };
    run();
}

/** @deprecated Use fetchMemberState + evaluateMemberStateAccess */
export async function loadAndEvaluateUserProfileSupabase(uid, options) {
    void uid;
    const supabase = await getSupabase();
    const { state } = await fetchMemberState(supabase);
    return evaluateMemberStateAccess(state, options);
}

export { isStaffUser, isCrmStaffUser, isAdminUser, fetchMemberState, evaluateMemberStateAccess } from '/assets/js/supabase-member-access.js';
