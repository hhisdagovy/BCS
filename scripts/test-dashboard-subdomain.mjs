// The member area lives at dashboard.bcs.ad, and the public site has to
// tell the truth about a session it cannot read.
//
// This file covers the whole switch in one place: the builders emit the
// subdomain, the generated HTML carries it, the hint decides the chip on
// every origin class, gates and logout land where they should, and a
// post-login next path cannot leave the origin. The nav checks run the
// real nav-component.js in a DOM stub, because grepping strings would
// not prove what a member actually sees.
//
//   node --test scripts/test-dashboard-subdomain.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
    hostnameClass,
    readMemberHint,
    memberHintCookie,
    navAuthDecision,
    resolveAuthPage,
    resolveSignedInDestination,
    resolveLogoutDestination,
    safeLoginNext,
} from '../assets/js/member-origin.js';
import { publicNav, buildNav, bcsNavAuthDecision } from '../assets/js/nav-markup.mjs';
import { buildPublicFooter } from '../assets/js/footer-markup.mjs';
import { navFallbackHtml, footerFallbackHtml } from './nav-footer-fallback.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('hosts sort into public, dashboard, app, and everything else', () => {
    for (const host of ['bcs.ad', 'www.bcs.ad', 'pricing.bcs.ad', 'BCS.AD']) {
        assert.equal(hostnameClass(host), 'public', host);
    }
    assert.equal(hostnameClass('dashboard.bcs.ad'), 'dashboard');
    assert.equal(hostnameClass('app.bcs.ad'), 'app');
    for (const host of ['localhost', '127.0.0.1', '100.126.92.122', 'crm.bcs.ad', 'bcs.ad.evil.example', '']) {
        assert.equal(hostnameClass(host), 'other', host);
    }
});

test('builders default to the subdomain, login at /login and dashboard at the root', () => {
    const nav = publicNav('https://bcs.ad/');
    assert.ok(nav.includes('<a href="https://dashboard.bcs.ad/login" class="nav-auth-chip">'));
    assert.ok(!nav.includes('https://bcs.ad/login'));

    const member = buildNav('public', 'https://bcs.ad/', { authDecision: 'public-dashboard', isLoggedIn: true });
    assert.ok(member.includes('<a href="https://dashboard.bcs.ad/" class="nav-dashboard-chip">'));
    assert.ok(!member.includes('nav-auth-chip'), 'updateAuthButton must not be able to claim the chip');
    assert.ok(!member.includes('nav-member-menu'), 'public production never gets the member menu');
    assert.ok(member.includes('TRACK RECORD'), 'the public links stay');

    const footer = buildPublicFooter('https://bcs.ad/');
    assert.ok(footer.includes('<a href="https://dashboard.bcs.ad/login">Sign In</a>'));
    assert.ok(footer.includes('<a href="https://dashboard.bcs.ad/">Dashboard</a>'));

    const fallback = navFallbackHtml() + footerFallbackHtml();
    assert.ok(fallback.includes('https://dashboard.bcs.ad/login'));
    assert.ok(!/https:\/\/(www\.)?bcs\.ad\/(login|dashboard)\b/.test(fallback));
});

test('no generated HTML still sends login or dashboard to bcs.ad', () => {
    const offenders = [];
    let checked = 0;
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '_site') continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.html')) {
                checked += 1;
                if (/https:\/\/(www\.)?bcs\.ad\/(login|dashboard)["?#\/]/.test(fs.readFileSync(full, 'utf8'))) {
                    offenders.push(path.relative(ROOT, full));
                }
            }
        }
    };
    walk(ROOT);
    assert.ok(checked > 300, `only ${checked} html files checked`);
    assert.deepEqual(offenders, []);
});

test('the hint decides the chip, and the two copies agree on every row', () => {
    // hostname, hint, old flag, expected
    const rows = [
        ['bcs.ad', '1', false, 'public-dashboard'],
        ['bcs.ad', '1', true, 'public-dashboard'],
        ['bcs.ad', '0', true, 'public-login'],
        ['bcs.ad', '0', false, 'public-login'],
        ['bcs.ad', null, true, 'public-dashboard'],
        ['bcs.ad', null, false, 'public-login'],
        ['www.bcs.ad', '1', false, 'public-dashboard'],
        ['pricing.bcs.ad', '0', true, 'public-login'],
        ['dashboard.bcs.ad', '1', true, 'member'],
        ['dashboard.bcs.ad', '0', true, 'member'],
        ['dashboard.bcs.ad', null, false, 'public-login'],
        ['100.126.92.122', '1', true, 'member'],
        ['100.126.92.122', null, false, 'public-login'],
        ['localhost', '0', true, 'member'],
    ];
    for (const [hostname, hint, hasFlag, expected] of rows) {
        const label = `${hostname} hint=${hint} flag=${hasFlag}`;
        assert.equal(navAuthDecision({ hostname, hint, hasFlag }), expected, label);
        assert.equal(bcsNavAuthDecision(hostname, hint, hasFlag), expected, label + ' (nav copy)');
    }
});

test('the hint cookie carries one digit and only exists on bcs.ad', () => {
    const remembered = memberHintCookie('1', { hostname: 'dashboard.bcs.ad', remember: true });
    assert.match(remembered, /^bcs_member_hint=1; Domain=bcs\.ad; Path=\/; Secure; SameSite=Lax; Max-Age=\d+$/);
    const session = memberHintCookie('1', { hostname: 'dashboard.bcs.ad', remember: false });
    assert.ok(!session.includes('Max-Age'), 'a session sign-in gets a session cookie');
    assert.ok(memberHintCookie('0', { hostname: 'bcs.ad' }).includes('Max-Age='), 'a 0 outlives stale flags');
    assert.equal(memberHintCookie('1', { hostname: 'localhost' }), null);
    assert.equal(memberHintCookie('1', { hostname: 'bcs.ad.evil.example' }), null);

    assert.equal(readMemberHint('a=1; bcs_member_hint=1; b=2'), '1');
    assert.equal(readMemberHint('bcs_member_hint=0'), '0');
    assert.equal(readMemberHint('bcs_member_hint=member@example.com'), null);
    assert.equal(readMemberHint(''), null);
});

test('gates resolve to the origin that owns the session, mirrors included', () => {
    // A guide passes ../../login.html. From its trailing-slash mirror that
    // path 404s, so the resolver ignores the climb and names the page.
    assert.equal(resolveAuthPage('../../login.html', 'bcs.ad'), 'https://dashboard.bcs.ad/login.html');
    assert.equal(resolveAuthPage('../../upgrade.html', 'pricing.bcs.ad'), 'https://dashboard.bcs.ad/upgrade.html');
    assert.equal(resolveAuthPage('login.html', 'www.bcs.ad'), 'https://dashboard.bcs.ad/login.html');
    assert.equal(resolveAuthPage('welcome-setup.html', 'bcs.ad'), 'https://dashboard.bcs.ad/welcome-setup.html');
    assert.equal(resolveAuthPage('maintenance.html', 'bcs.ad'), 'https://dashboard.bcs.ad/maintenance.html');
    assert.equal(resolveAuthPage('../../login.html', 'dashboard.bcs.ad'), '/login.html');
    assert.equal(resolveAuthPage('../../login.html', '100.126.92.122'), '/login.html');
    assert.equal(resolveAuthPage('/login.html', 'localhost'), '/login.html');
    assert.equal(resolveAuthPage('login.html?reason=session', 'bcs.ad'),
        'https://dashboard.bcs.ad/login.html?reason=session');
    // Pages that are not auth pages come back untouched, member links included.
    assert.equal(resolveAuthPage('dashboard-v2.html', 'bcs.ad'), 'dashboard-v2.html');
    assert.equal(resolveAuthPage('https://example.com/login.html', 'bcs.ad'), 'https://example.com/login.html');
});

test('a confirmed session leaves public production for the dashboard', () => {
    assert.equal(resolveSignedInDestination('dashboard.html', 'bcs.ad'), 'https://dashboard.bcs.ad/');
    assert.equal(resolveSignedInDestination('/pages/guides/aapl-options-volume/', 'bcs.ad'),
        'https://dashboard.bcs.ad/pages/guides/aapl-options-volume/');
    assert.equal(resolveSignedInDestination('dashboard.html', 'dashboard.bcs.ad'), 'dashboard.html');
    assert.equal(resolveSignedInDestination('dashboard.html', 'localhost'), 'dashboard.html');
    assert.equal(resolveSignedInDestination('/pages/guides/x/', 'dashboard.bcs.ad'), '/pages/guides/x/');
});

test('logout goes to the real homepage, forced login stays put', () => {
    assert.equal(resolveLogoutDestination('index.html', 'dashboard.bcs.ad'), 'https://bcs.ad/');
    assert.equal(resolveLogoutDestination('../../index.html', 'dashboard.bcs.ad'), 'https://bcs.ad/');
    assert.equal(resolveLogoutDestination('index.html', 'bcs.ad'), 'index.html');
    assert.equal(resolveLogoutDestination('index.html', 'localhost'), 'index.html');
    assert.equal(resolveLogoutDestination('login.html', 'dashboard.bcs.ad'), 'login.html');
    assert.equal(resolveLogoutDestination('/login.html?reason=account_issue', 'dashboard.bcs.ad'),
        '/login.html?reason=account_issue');
});

test('a next path cannot leave the origin', () => {
    assert.equal(safeLoginNext('/pages/guides/aapl-options-volume/'), '/pages/guides/aapl-options-volume/');
    assert.equal(safeLoginNext('/dashboard.html#spy'), '/dashboard.html#spy');
    for (const bad of ['//evil.example/x', '/\\evil.example', 'https://evil.example', 'dashboard.html', '', null, 7]) {
        assert.equal(safeLoginNext(bad), null, String(bad));
    }
});

/* Run the real nav-component.js the way a page does, and read the nav it
   injected. Storage, cookie, and hostname are the only inputs a visitor
   brings, so they are the only knobs here. */
function renderRuntimeNav({ hostname, cookie = '', flag = false, type = 'public', base = '' }) {
    let injected = null;
    const placeholder = {
        getAttribute: (name) => (name === 'data-nav-type' ? type : name === 'data-base' ? base : null),
        parentNode: { replaceChild(nav) { injected = nav; } },
    };
    const storage = {
        getItem: (key) => (flag && key === 'bluechip_logged_in' ? 'true' : null),
        setItem() {}, removeItem() {}, key: () => null, length: 0,
    };
    const sandbox = {
        window: {},
        document: {
            cookie,
            documentElement: { classList: { add() {}, remove() {}, contains: () => false }, setAttribute() {}, removeAttribute() {} },
            getElementById: (id) => (id === 'nav-placeholder' ? placeholder : null),
            querySelector: () => null,
            querySelectorAll: () => [],
            createElement: (tag) => {
                const attrs = {};
                return {
                    tagName: tag.toUpperCase(),
                    className: '',
                    innerHTML: '',
                    style: {},
                    dataset: {},
                    classList: { add() {}, remove() {}, toggle: () => false, contains: () => false },
                    setAttribute(name, value) { attrs[name] = String(value); },
                    getAttribute(name) { return name in attrs ? attrs[name] : null; },
                    hasAttribute(name) { return name in attrs; },
                    removeAttribute(name) { delete attrs[name]; },
                    addEventListener() {},
                    appendChild() {},
                    insertBefore() {},
                    insertAdjacentHTML() {},
                    querySelector: () => null,
                    querySelectorAll: () => [],
                    parentNode: { removeChild() {}, insertBefore() {} },
                };
            },
            head: { appendChild() {} },
            body: { insertBefore() {}, style: {}, dataset: {} },
            scripts: [],
            addEventListener() {},
        },
        localStorage: storage,
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 },
        setTimeout: () => 0,
        clearTimeout() {},
        setInterval: () => 0,
        requestAnimationFrame(fn) { fn(); },
        addEventListener() {},
        location: { href: `https://${hostname}/index.html`, hostname, replace() {} },
        navigator: { vendor: '' },
        scrollY: 0,
        scrollTo() {},
        innerWidth: 1400,
        XMLHttpRequest: function () { this.open = () => {}; this.send = () => { this.status = 0; }; },
        URL,
        console,
    };
    sandbox.window = sandbox;
    sandbox.window.CSS = { supports: () => false };
    vm.runInContext(read('assets/js/nav-component.js'), vm.createContext(sandbox));
    assert.ok(injected, 'nav-component.js injected nothing');
    return injected.innerHTML;
}

test('the runtime nav shows a member a Dashboard chip on bcs.ad, not a Login chip', () => {
    const member = renderRuntimeNav({ hostname: 'bcs.ad', cookie: 'bcs_member_hint=1' });
    assert.ok(member.includes('class="nav-dashboard-chip"'));
    assert.ok(member.includes('href="https://dashboard.bcs.ad/"'));
    assert.ok(!member.includes('nav-member-menu'));
    assert.ok(!member.includes('<span>Login</span>'));

    // Signed out on the dashboard, stale flag still on bcs.ad. The 0 wins.
    const signedOut = renderRuntimeNav({ hostname: 'bcs.ad', cookie: 'bcs_member_hint=0', flag: true });
    assert.ok(signedOut.includes('href="https://dashboard.bcs.ad/login"'));
    assert.ok(!signedOut.includes('nav-member-menu'));

    // Nobody has written a hint yet, so the old flag is the only evidence.
    const legacy = renderRuntimeNav({ hostname: 'pricing.bcs.ad', flag: true });
    assert.ok(legacy.includes('class="nav-dashboard-chip"'));

    const visitor = renderRuntimeNav({ hostname: 'www.bcs.ad' });
    assert.ok(visitor.includes('href="https://dashboard.bcs.ad/login"'));
});

test('the dashboard and previews keep the old nav, relative links included', () => {
    const dashboard = renderRuntimeNav({ hostname: 'dashboard.bcs.ad', flag: true });
    assert.ok(dashboard.includes('nav-member-menu'));
    assert.ok(dashboard.includes('href="dashboard-v2.html"'), 'the beta link stays relative');

    const preview = renderRuntimeNav({ hostname: '100.126.92.122', base: '../../' });
    assert.ok(preview.includes('href="../../login"'), 'a preview never bounces to production');
    assert.ok(!preview.includes('dashboard.bcs.ad'));

    const previewMember = renderRuntimeNav({ hostname: 'localhost', flag: true });
    assert.ok(previewMember.includes('nav-member-menu'));

    // A member page still served on bcs.ad keeps its member nav and its
    // sign-out. The public-nav rule is about public pages.
    const internal = renderRuntimeNav({ hostname: 'bcs.ad', type: 'internal' });
    assert.ok(internal.includes('nav-member-menu'));
});

test('the hint lifecycle is wired where sessions are confirmed and ended', () => {
    const auth = read('assets/js/supabase-auth-check.js');
    const login = read('assets/js/pages/login-app.js');
    assert.ok(login.includes("writeMemberHint('1', { remember: rememberMe });"), 'sign-in writes the hint');
    assert.ok(auth.includes("writeMemberHint('0');\n    window.location.replace(resolveLogoutDestination"),
        'logout writes 0 before the redirect');
    // No-session only proves something on the dashboard origin.
    const noSessionWrites = auth.match(/hostnameClass\(window\.location\.hostname\) === 'dashboard'\) writeMemberHint\('0'\)/g) || [];
    assert.equal(noSessionWrites.length, 2, 'redirectToLogin and redirectIfLoggedIn, dashboard only');
    assert.ok(auth.includes('refreshMemberHint();'), 'a confirmed session refreshes it');
});

test('an existing session honors next instead of dumping the member on the dashboard', () => {
    const login = read('assets/js/pages/login-app.js');
    assert.ok(login.includes("redirectIfLoggedIn(pendingLoginNext() || 'dashboard.html'"));
    assert.ok(login.includes("safeLoginNext(new URLSearchParams(window.location.search).get('next'))"));
    assert.ok(login.includes('beforeRedirect()'), 'the stored next clears only once the redirect is real');
    // The inline setter in login.html applies the same rule.
    const html = read('login.html');
    assert.ok(html.includes("next.charAt(1)!=='/'"), 'login.html rejects //host');
});

test('trade-desk-mcp allows the dashboard origin in code, checkout does not', () => {
    assert.ok(read('supabase/functions/trade-desk-mcp/index.ts')
        .includes('"https://bcs.ad,https://www.bcs.ad,https://dashboard.bcs.ad"'));
    assert.ok(!read('supabase/functions/_shared/checkout.ts').includes('dashboard.bcs.ad'),
        'checkout origins stay as they are');
});

/* redirectToLogin lives in a module that imports the Supabase browser
   client, so it cannot be imported here. Lift the real function out and
   run it with the real origin resolvers instead: a string grep would not
   prove where a member actually lands after signing in. */
function runRedirectToLogin({ hostname, pathname, search = '', hash = '', loginPath }) {
    const auth = read('assets/js/supabase-auth-check.js');
    const match = auth.match(/export function redirectToLogin\([\s\S]*?\n}\n/);
    assert.ok(match, 'redirectToLogin not found in supabase-auth-check.js');
    const hints = [];
    const sandbox = {
        window: { location: { hostname, pathname, search, hash, href: '' } },
        clearLegacyLoginFlags() {},
        writeMemberHint(value) { hints.push(value); },
        hostnameClass,
        resolveAuthPage: (path) => resolveAuthPage(path, hostname),
    };
    vm.runInContext(match[0].replace('export function', 'function') + '\nredirectToLogin(' +
        JSON.stringify(loginPath || null) + ');', vm.createContext(sandbox));
    return { href: sandbox.window.location.href, hints };
}

test('redirectToLogin keeps the query string in next, not just the path', () => {
    // A member bounced off a filtered view has to come back to that view.
    // Pathname plus hash alone silently dropped ?symbol=SPY&range=5d.
    const member = runRedirectToLogin({
        hostname: 'dashboard.bcs.ad',
        pathname: '/dashboard-v2.html',
        search: '?symbol=SPY&range=5d',
        hash: '#spy',
    });
    const memberUrl = new URL(member.href, 'https://dashboard.bcs.ad');
    assert.equal(memberUrl.pathname, '/login.html');
    assert.equal(memberUrl.searchParams.get('reason'), 'session');
    assert.equal(memberUrl.searchParams.get('next'), '/dashboard-v2.html?symbol=SPY&range=5d#spy');
    assert.equal(safeLoginNext(memberUrl.searchParams.get('next')),
        '/dashboard-v2.html?symbol=SPY&range=5d#spy', 'the login page accepts what the gate wrote');
    assert.deepEqual(member.hints, ['0'], 'no session on the dashboard still writes 0');

    // A gated guide on the public site, mirror climb and all.
    const guide = runRedirectToLogin({
        hostname: 'bcs.ad',
        pathname: '/pages/guides/aapl-options-volume/',
        search: '?tab=flow',
        hash: '#levels',
        loginPath: '../../login.html',
    });
    const guideUrl = new URL(guide.href);
    assert.equal(guideUrl.origin + guideUrl.pathname, 'https://dashboard.bcs.ad/login.html');
    assert.equal(guideUrl.searchParams.get('next'), '/pages/guides/aapl-options-volume/?tab=flow#levels');
    assert.deepEqual(guide.hints, [], 'no session on bcs.ad proves nothing, so no hint write');

    // Nothing to preserve stays nothing, and a login path that already
    // carries a query gets an ampersand, not a second question mark.
    const plain = runRedirectToLogin({ hostname: 'dashboard.bcs.ad', pathname: '/account.html' });
    assert.equal(new URL(plain.href, 'https://dashboard.bcs.ad').searchParams.get('next'), '/account.html');
    const queried = runRedirectToLogin({
        hostname: 'dashboard.bcs.ad', pathname: '/account.html', search: '?x=1',
        loginPath: 'login.html?reason=session',
    });
    assert.equal(new URL(queried.href, 'https://dashboard.bcs.ad').searchParams.get('next'),
        '/account.html?x=1');
});

test('the Dashboard chip keeps the crest-only nav until the wordmark fits', () => {
    const css = read('assets/css/nav-premium.css');
    const band = css.match(/@media \(min-width: 900px\) and \(max-width: 959px\) \{[\s\S]*?\n\}\n/);
    assert.ok(band, 'the chip band is gone from nav-premium.css');
    // Chip only. A visitor at 920px keeps the wordmark they always had.
    assert.ok(band[0].includes(':has(.nav-dashboard-chip)'));
    assert.ok(!band[0].includes('pricing'), 'the band must not catch the visitor nav');
    assert.ok(band[0].includes(':is(.nav-brand-divider, .nav-brand-wordmark)'));
    assert.ok(band[0].includes('--nav-zone-gap: 1rem'));
});

test('nav-premium preloads carry the version global.css imports', () => {
    // New nav JS paired with cached nav CSS renders the chip unstyled, so
    // the import version moved with the chip. A preload left on the old
    // version fetches CSS nothing uses, so the six preloads move with it.
    const imported = read('assets/css/global.css').match(/nav-premium\.css\?v=([\w-]+)/);
    assert.ok(imported, 'global.css no longer imports a versioned nav-premium.css');
    const versions = new Set();
    let preloads = 0;
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '_site' ||
                entry.name === '.verify-scratch') continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.html')) {
                for (const m of fs.readFileSync(full, 'utf8').matchAll(/nav-premium\.css\?v=([\w-]+)/g)) {
                    versions.add(m[1]);
                    preloads += 1;
                }
            }
        }
    };
    walk(ROOT);
    assert.ok(preloads >= 6, `only ${preloads} nav-premium preloads found`);
    assert.deepEqual([...versions], [imported[1]]);
});
