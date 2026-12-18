#!/usr/bin/env node
/* test-logout-redirect.mjs — logging out of the site lands on the homepage
 * (index.html), not the login page. Same for the CRM: logging out lands on
 * the main site homepage (https://bcs.ad/), not the CRM login form.
 *
 * Only user-initiated logout changes. The auth gate (redirectToLogin,
 * requireAuth) and the forced account flows (redirectToAccountIssue,
 * redirectToInactiveAccount, the admin access-denied bounce) still send
 * the user to login.html, because those users need to sign in.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFile(join(repoRoot, p), 'utf8');

const AUTH_CHECK = await read('assets/js/supabase-auth-check.js');
const NAV = await read('assets/js/nav-component.js');
const CRM_DELEGATION = await read('crm/scripts/events/delegation.js');

const USER_LOGOUT_PAGES = [
    'assets/js/pages/account-app.js',
    'assets/js/pages/earnings-calendar-app.js',
    'assets/js/pages/admin-app.js',
    'assets/js/pages/dashboard-v2-app.js',
    'assets/js/pages/trade-planner-app.js',
    'assets/js/pages/trading-journal-app.js',
    'assets/js/pages/dashboard-app.js',
];

test('performSupabaseLogout defaults to the homepage', () => {
    // The destination now passes through resolveLogoutDestination, which
    // turns index.html on the dashboard origin into https://bcs.ad/. The
    // mapping itself is covered in test-dashboard-subdomain.mjs.
    assert.ok(AUTH_CHECK.includes("window.location.replace(resolveLogoutDestination(loginPath || 'index.html'));"), 'default is index.html');
    assert.ok(!AUTH_CHECK.includes("window.location.replace(loginPath || 'login.html');"), 'no login.html default');
});

test('every user-initiated logout call site goes to index.html', async () => {
    for (const page of USER_LOGOUT_PAGES) {
        const src = await read(page);
        assert.ok(!src.includes("performSupabaseLogout('login.html')") || page.endsWith('admin-app.js'), `${page} still logs out to login.html`);
        assert.ok(src.includes("performSupabaseLogout('index.html')"), `${page} has no index.html logout`);
    }
});

test('the nav logout link goes to index.html', () => {
    assert.ok(NAV.includes("var loginPath = base + 'index.html';"), 'nav logout path');
    assert.ok(!NAV.includes("var loginPath = base + 'login.html';"), 'nav still points at login.html');
});

test('the auth gate and forced account flows still use login.html', async () => {
    // This line asserted a construct redirectToLogin stopped using when it
    // gained reason and next, so it failed on clean main before the
    // subdomain switch. The intent stands: the gate goes to login, now
    // resolved to the origin that owns the session.
    assert.ok(AUTH_CHECK.includes("const target = resolveAuthPage(loginPath || 'login.html');"), 'redirectToLogin stays');
    assert.ok(AUTH_CHECK.includes("const target = redirectPath || 'login.html';"), 'requireAuth stays');
    assert.ok(AUTH_CHECK.includes("buildAuthStatusUrl(loginPath || 'login.html', ACCOUNT_ISSUE_REASON)"), 'account issue stays');
    assert.ok(AUTH_CHECK.includes("buildAuthStatusUrl(loginPath || 'login.html', INACTIVE_ACCOUNT_REASON)"), 'inactive account stays');
    const admin = await read('assets/js/pages/admin-app.js');
    assert.ok(admin.includes("await performSupabaseLogout('login.html');"), 'admin access-denied bounce stays');
});

test('CRM logout redirects to the main site homepage', () => {
    assert.ok(CRM_DELEGATION.includes("window.location.href = 'https://bcs.ad/';"), 'CRM logout goes to bcs.ad');
    const logoutBlock = CRM_DELEGATION.slice(CRM_DELEGATION.indexOf("action === 'logout'"));
    assert.ok(logoutBlock.indexOf('https://bcs.ad/') < logoutBlock.indexOf("action === 'return-main-site'"), 'redirect sits in the logout handler');
});
