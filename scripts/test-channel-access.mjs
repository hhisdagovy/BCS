// Signum six on the dashboard, other five locked (December 19th, 2026).
//
// The old version of this file pinned the bug in place: it asserted the
// bundle saw nine live channels, which stopped being true when TSM and
// AMD went live, and it never checked the feed, which ignored the list
// entirely and rendered every engine for a bundle member. A test that
// only reads the list cannot catch a surface that does not.
//
// So this file checks three things. The roster comes from tickers.ts and
// cannot drift. The access answer splits every plan correctly. And the
// surfaces that show signal rows, the alert feed and History, actually
// consult that answer before they query.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const { dashboardAccess, lockedEngineOffer, LIVE_TICKERS, SIGNUM_TICKERS } =
    await import(path.join(root, 'assets/js/channel-access.js'));

test('the browser roster is generated from tickers.ts, not kept by hand', () => {
    execFileSync('node', ['scripts/build-browser-tickers.mjs', '--check'], { cwd: root });
    assert.equal(LIVE_TICKERS.length, 11);
    assert.deepEqual(SIGNUM_TICKERS, ['SPY', 'TSLA', 'META', 'AAPL', 'MSFT', 'AMZN']);
    assert.ok(!LIVE_TICKERS.includes('NVDA'), 'NVDA is shadow');
    assert.doesNotMatch(read('assets/js/channel-access.js'), /'SPY', 'TSLA'/, 'channel-access keeps no private roster');
});

test('Signum gets six, and the other five live engines lock', () => {
    const a = dashboardAccess({ plan: 'bundle' });
    assert.deepEqual([...a.entitled].sort(), [...SIGNUM_TICKERS].sort());
    assert.deepEqual([...a.locked].sort(), ['AMD', 'CRM', 'GOOGL', 'SPCX', 'TSM']);
    assert.equal(a.display.length, 11);
    assert.deepEqual(a.display.slice(0, 6), a.entitled, 'your engines come first on the tape');
    assert.ok(!a.display.includes('NVDA'), 'a shadow engine is not offered as locked');
});

test('a stale stored row cannot widen Signum', () => {
    // Comp and test bundle rows still carry NVDA, and the plan decides.
    const a = dashboardAccess({ plan: 'bundle', allowedTicker: 'NVDA' });
    assert.ok(!a.entitled.includes('NVDA'));
    assert.equal(a.entitled.length, 6);
});

test('Vigil gets their one pick, including a newer engine', () => {
    assert.deepEqual(dashboardAccess({ plan: 'single', allowedTicker: 'TSM' }).entitled, ['TSM']);
    assert.deepEqual(dashboardAccess({ plan: 'single', allowedTicker: 'amd' }).entitled, ['AMD']);
    assert.equal(dashboardAccess({ plan: 'single', allowedTicker: 'TSM' }).locked.length, 10);
    assert.deepEqual(dashboardAccess({ plan: 'single' }).entitled, [], 'no pick, no engines');
    assert.deepEqual(dashboardAccess({ plan: 'single', allowedTicker: 'XXXX' }).entitled, []);
});

test('a legacy NVDA pick keeps its engine instead of vanishing', () => {
    const a = dashboardAccess({ plan: 'single', allowedTicker: 'NVDA' });
    assert.deepEqual(a.entitled, ['NVDA']);
    assert.equal(a.display[0], 'NVDA');
});

test('Oculus gets the live fleet, staff get the fleet plus NVDA', () => {
    assert.equal(dashboardAccess({ plan: 'full' }).entitled.length, 11);
    assert.deepEqual(dashboardAccess({ plan: 'full' }).locked, []);
    const staff = dashboardAccess({ isStaff: true });
    assert.equal(staff.entitled.length, 12);
    assert.ok(staff.entitled.includes('NVDA'));
});

test('no plan means nothing entitled, and the fleet shows locked', () => {
    for (const input of [{}, null, { plan: '' }, { plan: 'mystery' }]) {
        const a = dashboardAccess(input);
        assert.deepEqual(a.entitled, []);
        assert.equal(a.locked.length, 11);
    }
});

test('view-as is staff only, and it only ever narrows', () => {
    assert.equal(dashboardAccess({ isStaff: true, viewAs: 'signum' }).entitled.length, 6);
    assert.equal(dashboardAccess({ isStaff: true, viewAs: 'vigil' }).entitled.length, 1);
    // A member adding the parameter gets their own plan back, unchanged.
    assert.equal(dashboardAccess({ plan: 'single', allowedTicker: 'SPY', viewAs: 'signum' }).entitled.length, 1);
    assert.equal(dashboardAccess({ isStaff: true, viewAs: 'everything' }).entitled.length, 12);
});

test('a locked engine offers only what is actually for sale', () => {
    const bundle = dashboardAccess({ plan: 'bundle' });
    const offer = lockedEngineOffer('CRM', bundle);
    // Oculus went on sale December 19th, 2026, so the five outside
    // Signum point at its card now instead of a contact form.
    assert.match(offer.line, /Oculus, every live Signal Engine/);
    assert.equal(offer.href, 'https://pricing.bcs.ad/#oculus');
    const vigil = dashboardAccess({ plan: 'single', allowedTicker: 'SPY' });
    assert.match(lockedEngineOffer('META', vigil).href, /#bundle/, 'an engine inside Signum names the cheaper plan');
    assert.equal(lockedEngineOffer('TSM', vigil).href, 'https://pricing.bcs.ad/#oculus');
    assert.equal(lockedEngineOffer('TSM', dashboardAccess({})).href, '/contact.html', 'no plan, no upgrade pitch');
});

test('the feed and History consult the answer before they query', () => {
    const app = read('assets/js/pages/dashboard-app.js');
    assert.match(app, /tickerFilters: access\.entitled/, 'the dashboard hands the entitled set to the feed');
    assert.doesNotMatch(app, /row-blurred|applyChannelVisibilityToPanel/, 'the blur is gone');

    const feed = read('assets/js/backend-signals.js');
    assert.match(feed, /q = q\.in\('stock', _tickerFilters\)/, 'the query asks only for paid engines');
    assert.match(feed, /_tickerFilters\.includes\(stockUpper\(s\.stock\)\)/, 'the REST fallback filters too');

    const history = read('assets/js/pages/signal-history-app.js');
    assert.match(history, /_allowedTickers = memberAccess\.entitled/, 'History reads the same answer');
    assert.equal((history.match(/q = scopeSignals\(q\)/g) || []).length, 3, 'stats, archive, and heatmap all scope');
    assert.match(history, /scopeSignals\(_supabase/, 'the total count scopes too');
    assert.match(history, /hfc-locked/, 'locked pills stay visible');
});

test('planned levels stay planned, and a closed row shows no live stop', () => {
    const feed = read('assets/js/backend-signals.js');
    const row = feed.slice(feed.indexOf('function compactAlertRow'), feed.indexOf('/* ── Render'));
    assert.match(row, /s\.play_tp1,s\.play_tp2,s\.play_tp3/);
    assert.doesNotMatch(row, /tp'\+?\(i\+1\)\+'_price'|actual > 0 \? actual/, 'a touch price never replaces the target');
    assert.match(row, /const live = closed \? null : finiteAlertNumber\(s\.active_stop_price\)/);
});

test('the tape shows locks instead of blurred numbers', () => {
    const workspace = read('assets/js/pages/dashboard-workspace.mjs');
    assert.match(workspace, /dd-tape-locked/);
    assert.match(workspace, /renderLockedEngine/);
    assert.doesNotMatch(workspace, /blur\(/);
    assert.doesNotMatch(read('assets/css/pages/dashboard-workspace.css'), /\.dd-(tape-locked|locked-engine)[^{]*\{[^}]*blur/);
});

test('sector research counts only the engines the member owns', () => {
    const sector = read('assets/js/pages/trade-desk-sector-research.js');
    assert.match(sector, /\.in\('stock',scope\)/);
    assert.match(sector, /\(engines\|\|\[\]\)\.includes\(ticker\)/);
    const desk = read('assets/js/pages/trade-desk-journal.js');
    assert.match(desk, /window\.bcsDashboardAccess\?\.entitled/, 'embedded desk follows the dashboard preview');
    assert.equal((desk.match(/engines:/g) || []).length >= 4, true);
});

test('settings, admin, and the upgrade page speak Vigil and Signum', () => {
    for (const file of ['admin.html', 'upgrade.html', 'assets/js/pages/account-app.js',
        'assets/js/pages/admin-app.js', 'assets/js/pages/dashboard-v2-app.js']) {
        assert.doesNotMatch(read(file), /Single [Cc]hannel|Full [Bb]undle/, file + ' keeps no old plan name');
    }
    const admin = read('admin.html');
    assert.equal((admin.match(/value="bundle">Signum/g) || []).length, 2, 'add and edit both offer Signum');
    assert.equal((admin.match(/value="single">Vigil/g) || []).length, 2, 'add and edit both offer Vigil');
    // (2026-12-19, his calls) Oculus is grantable in admin at the eleven
    // live engines, and later that evening it went on sale at $7,995
    // founding lifetime. Checkout sells exactly three plans by name;
    // the admin row value "full" is not a plan the browser can ask for.
    assert.equal((admin.match(/value="full">Oculus/g) || []).length, 2, 'add and edit both offer Oculus');
    assert.match(read('supabase/functions/admin-create-member/index.ts'),
        /plan !== "bundle" && plan !== "single" && plan !== "full"/);
    const checkout = read('supabase/functions/_shared/checkout.ts');
    assert.match(checkout, /!\(planId in CHECKOUT_PLANS\)/, 'checkout only sells its named plans');
    assert.match(checkout, /Plan must be "single", "bundle", or "oculus"\./, 'checkout sells Vigil, Signum, and Oculus');
    assert.doesNotMatch(checkout, /^  full: \{/m, '"full" is an entitlement row value, never a checkout plan');
    assert.match(read('supabase/functions/_shared/entitlements.ts'),
        /plan === "full" \|\| plan === "oculus"\) return \[\.\.\.LIVE_TICKERS\]/);
    assert.match(read('assets/js/supabase-member-access.js'),
        /\['bundle', 'full', 'oculus'\]\.includes\(plan\)/, 'Oculus passes the Signum tools gate');
    const app = read('assets/js/pages/admin-app.js');
    assert.match(app, /allowed_tickers: plan === 'full' \? \[\.\.\.LIVE_TICKERS\] : plan === 'bundle' \? \[\.\.\.SIGNUM_TICKERS\]/,
        'an edited Signum grant stores the six, not an empty list');
    assert.doesNotMatch(app, /\['SPY', 'TSLA', 'META', 'AAPL', 'MSFT', 'AMZN'\]/,
        'admin reads the generated roster');
});
