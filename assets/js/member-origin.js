// Which origin owns the member area, and the hint that lets the public
// site tell the truth about it.
//
// dashboard.bcs.ad serves the same files as bcs.ad, but a Supabase session
// lives in origin storage, so it does not travel between the two. Public
// pages therefore cannot read the session that counts. Instead the member
// origin leaves a small cookie on the shared bcs.ad domain: 1 means this
// browser signed in and has not signed out, 0 means it signed out or the
// dashboard found no session, and absent means nobody has said yet. The
// cookie carries no email, no id, and no token. It picks a nav chip, and
// nothing trusts it for access. Every gate still asks Supabase.
//
// Previews, localhost, and tailnet addresses are none of these hosts, so
// they keep the old same-origin behavior and never bounce to production.

export const DASHBOARD_ORIGIN = 'https://dashboard.bcs.ad';
export const DASHBOARD_LOGIN_URL = DASHBOARD_ORIGIN + '/login';
export const DASHBOARD_HOME_URL = DASHBOARD_ORIGIN + '/';
export const MEMBER_HINT_COOKIE = 'bcs_member_hint';

const PUBLIC_HOSTS = ['bcs.ad', 'www.bcs.ad', 'pricing.bcs.ad'];
const DASHBOARD_HOST = 'dashboard.bcs.ad';
const APP_HOST = 'app.bcs.ad';
const HINT_MAX_AGE = 180 * 24 * 60 * 60;

/* 'public' for the marketing origins, 'dashboard' and 'app' for the
   two member origins, 'other' for previews and anything else. */
export function hostnameClass(hostname) {
    const host = String(hostname || '').toLowerCase();
    if (host === DASHBOARD_HOST) return 'dashboard';
    if (host === APP_HOST) return 'app';
    if (PUBLIC_HOSTS.indexOf(host) >= 0) return 'public';
    return 'other';
}

export function currentHostname() {
    return typeof window !== 'undefined' && window.location
        ? String(window.location.hostname || '')
        : '';
}

export function isBcsHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return host === 'bcs.ad' || host.endsWith('.bcs.ad');
}

/* '1', '0', or null when the cookie is absent or holds anything else. */
export function readMemberHint(cookieString) {
    const raw = cookieString != null
        ? cookieString
        : (typeof document !== 'undefined' ? document.cookie : '');
    const parts = String(raw || '').split(';');
    for (let i = 0; i < parts.length; i += 1) {
        const eq = parts[i].indexOf('=');
        if (eq < 0) continue;
        if (parts[i].slice(0, eq).trim() !== MEMBER_HINT_COOKIE) continue;
        const value = parts[i].slice(eq + 1).trim();
        return value === '1' || value === '0' ? value : null;
    }
    return null;
}

/* The cookie string for a hint value, or null off bcs.ad, where a
   Domain=bcs.ad cookie would not stick anyway. A remembered sign-in gets
   a long life and a session-only sign-in gets a session cookie, so the
   chip stops claiming membership when the session it describes ends.
   A 0 always gets the long life: it has to keep beating stale storage
   flags left behind on the public origin. */
export function memberHintCookie(value, options) {
    const opts = options || {};
    const hostname = opts.hostname != null ? opts.hostname : currentHostname();
    if (!isBcsHost(hostname)) return null;
    const hint = value === '1' || value === 1 ? '1' : '0';
    let cookie = MEMBER_HINT_COOKIE + '=' + hint +
        '; Domain=bcs.ad; Path=/; Secure; SameSite=Lax';
    if (hint === '0' || opts.remember) cookie += '; Max-Age=' + HINT_MAX_AGE;
    return cookie;
}

export function writeMemberHint(value, options) {
    const cookie = memberHintCookie(value, options);
    if (!cookie || typeof document === 'undefined') return false;
    try {
        document.cookie = cookie;
        return true;
    } catch (_) {
        return false;
    }
}

/* What the public nav should render. Public production never gets the
   member menu, because its links and its sign-out would act on an origin
   that holds no current session. It gets a Dashboard chip when the hint
   says 1, or when nobody has written a hint yet and an old storage flag
   is the only evidence there is. A 0 beats that flag. The dashboard and
   previews keep the old logic, since there the flag and the session live
   on the same origin. */
export function navAuthDecision(options) {
    const opts = options || {};
    const kind = hostnameClass(opts.hostname);
    const hasFlag = !!opts.hasFlag;
    if (kind !== 'public') return hasFlag ? 'member' : 'public-login';
    const hint = opts.hint === '1' || opts.hint === '0' ? opts.hint : null;
    if (hint === '1') return 'public-dashboard';
    if (hint === '0') return 'public-login';
    return hasFlag ? 'public-dashboard' : 'public-login';
}

const AUTH_PAGES = ['login.html', 'upgrade.html', 'welcome-setup.html', 'maintenance.html'];

function splitSuffix(path) {
    const m = String(path || '').match(/^([^?#]*)([\s\S]*)$/);
    return { base: m ? m[1] : '', suffix: m ? m[2] : '' };
}

/* Resolve one of the member auth pages (login, upgrade, welcome setup,
   maintenance) from whatever relative path a caller passed. Public
   production goes to the dashboard origin, so nobody signs in twice.
   Everywhere else the page resolves at the site root of the current
   origin. Root-absolute rather than the caller's '../../' matters here:
   a guide's trailing-slash mirror sits one directory deeper than the
   guide, and '../../login.html' from the mirror is a 404 today. Paths
   that are not auth pages come back untouched. */
export function resolveAuthPage(path, hostname) {
    const raw = String(path || '');
    if (/^https?:\/\//i.test(raw)) return raw;
    const { base, suffix } = splitSuffix(raw);
    const name = base.split('/').pop();
    if (AUTH_PAGES.indexOf(name) < 0) return raw;
    const host = hostname != null ? hostname : currentHostname();
    if (hostnameClass(host) === 'public') return DASHBOARD_ORIGIN + '/' + name + suffix;
    return '/' + name + suffix;
}

/* Where a confirmed session goes from a public page. On public
   production the destination moves to the dashboard origin, with the
   dashboard itself at the root. A next path keeps its path, so a guide
   stays a guide. Other origins keep the destination as passed. */
export function resolveSignedInDestination(destination, hostname) {
    const dest = String(destination || 'dashboard.html');
    const host = hostname != null ? hostname : currentHostname();
    if (hostnameClass(host) !== 'public' || /^https?:\/\//i.test(dest)) return dest;
    const { base, suffix } = splitSuffix(dest);
    const name = base.split('/').pop();
    if (name === 'dashboard.html' || name === 'dashboard') return DASHBOARD_HOME_URL + suffix;
    if (base.charAt(0) === '/') return DASHBOARD_ORIGIN + base + suffix;
    return DASHBOARD_ORIGIN + '/' + base.replace(/^(\.\.\/|\.\/)+/, '') + suffix;
}

/* Logging out goes to the homepage. On the dashboard origin the relative
   index.html is the proxied homepage under the wrong name, so it becomes
   the real one. Forced login destinations are left exactly as the caller
   resolved them. */
export function resolveLogoutDestination(destination, hostname) {
    const dest = String(destination || 'index.html');
    const host = hostname != null ? hostname : currentHostname();
    if (hostnameClass(host) !== 'dashboard' || /^https?:\/\//i.test(dest)) return dest;
    const { base } = splitSuffix(dest);
    const name = base.split('/').pop();
    if (name === 'index.html' || name === 'index') return 'https://bcs.ad/';
    return dest;
}

/* A post-login next path, or null. One leading slash only: '//host' and
   '/\host' are other origins wearing a path's clothes. */
export function safeLoginNext(next) {
    if (typeof next !== 'string') return null;
    if (next.charAt(0) !== '/') return null;
    const second = next.charAt(1);
    if (second === '/' || second === '\\') return null;
    if (/[\u0000-\u001f\u007f]/.test(next)) return null;
    return next;
}
