#!/usr/bin/env node
/* test-signal-pages.mjs: all twenty generated channel pages and the hub.
 *
 * The live track-record strip was removed 2026-12-03 (the verdicts are
 * internal info, not for clients or potential clients). The hand-built
 * TSLA and SPY FAQs still hand-typed stale record numbers after that,
 * and this file used to pin those numbers in place. The twenty-channel
 * rollout on 2026-12-18 replaced every hand-built page at its own URL,
 * so the guard flipped: the old counts, verdict language, and aggregate
 * record claims now have to stay gone on every page, not two.
 *
 * Strategy copy runs at a high level only. No exact trigger threshold,
 * no indicator value, no soft-check count, no TP/stop geometry anywhere
 * in the setups or FAQ sections. A reader must not be able to
 * reconstruct an entry rule from these pages.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(repoRoot, p), 'utf8');
const status = JSON.parse(read('scripts/signal-pages/data/status.json')).modeByTicker;
const TICKERS = readdirSync(join(repoRoot, 'scripts/signal-pages/content'))
    .filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => f.replace('.json', '')).sort();
const PAGES = Object.fromEntries(TICKERS.map((t) => [t, read(`pages/signals/${t.toLowerCase()}-signal.html`)]));
const HUB = read('pages/signals.html');
const slice = (html) => html.slice(html.indexOf('<section class="sg-section sg-setups'), html.indexOf('</main>'));

const UNGROUNDED = [
    'Elon Musk Monitor',
    'Elon Musk Catalyst',
    'predictable breakout setups our signals capture',
    'Production Alerts',
    'Extremely High',
    'Force-close Thu 3:45 PM ET',
    'Weekly signals',
    'Daily signals',
    'multiple high-quality entries every session',
    '$0.01',
    '0.02 wide',
];

const SECRETS = [
    'When it triggers',
    'soft check',
    'hard rule',
    'MFI above',
    'RSI above',
    'MFI below',
    'RSI below',
    'MFI is rising',
    'RSI is rising',
    '0.52',
    '0.55',
    '0.48',
    '1.03 times',
    'ATR',
    'close location',
    '0.8 move',
    '1.0, 1.8',
    '3.0 move',
    '$0.50 counts',
    'every 10 minutes',
    'every 5 minutes',
    'scans run',
    '3 bars to confirm',
    '5 bars after',
    'trails 0.25',
    'trails 0.20',
    '3:50 PM',
    'strike 1 to 5',
    '10 minute bar',
    '4 hour chart',
    'three targets plus the stop',
    'Position management stops',
];

// The December 3rd leak, named exactly, plus the shapes it could return
// in. Sizing ranges are the one number family allowed, and they carry
// their window and sample, so nothing here matches them.
const LEAK = [
    '30 of 71 trades', '55 of 119 trades', 'data-verdict-symbol',
    'data-verdict-field', 'signal-page-verdicts.js', 'sp-record',
    'win rate', 'last 20', 'resolved trades',
];

test('twenty channels, eleven live and nine shadow, each at its own URL', () => {
    assert.equal(TICKERS.length, 20);
    assert.equal(TICKERS.filter((t) => status[t] === 'live').length, 11);
    for (const t of TICKERS) {
        assert.ok(PAGES[t].includes(`rel="canonical" href="https://bcs.ad/pages/signals/${t.toLowerCase()}-signal"`), t);
        assert.ok(PAGES[t].includes('sg-hero-floral pr-hero-floral'), `${t} keeps pricing's flower and its lighting`);
    }
});

for (const [name, html] of Object.entries(PAGES)) {
    test(`${name}: no ungrounded claims, no leak, no vendor, no pricing`, () => {
        for (const claim of [...UNGROUNDED, ...LEAK]) {
            assert.ok(!html.toLowerCase().includes(claim.toLowerCase()), `${name} still contains: ${claim}`);
        }
        assert.ok(!/\b(moomoo|yahoo|barchart|finnhub|polygon|supabase)\b/i.test(html), `${name} names a vendor`);
        assert.ok(!/\$(1,995|4,995|2,995|9,995)|VIGIL|SIGNUM|OCULUS/.test(html), `${name} carries pricing`);
        assert.ok(!html.includes('\u2014'), `${name} carries an em dash`);
        assert.ok(!/\b\d+ of \d+ trades\b/.test(html), `${name} hand-types a record count`);
    });

    test(`${name}: no engine secret survives in the setups or FAQ`, () => {
        const s = slice(html);
        assert.ok(s.length > 1000, 'setups+FAQ slice found');
        for (const secret of SECRETS) {
            assert.ok(!s.includes(secret), `${name} setups/FAQ still contains: ${secret}`);
        }
        assert.ok(!s.includes('<dt>When it triggers</dt>'), 'no trigger row');
    });

    test(`${name}: status reads honestly`, () => {
        if (status[name] === 'live') {
            assert.ok(!html.includes('sg-shadow-note'), `${name} is live and says shadow`);
            assert.ok(html.includes('data-channel-mode="live"'));
        } else {
            assert.ok(html.includes('<p class="sg-shadow-note">Shadow engine, not for sale</p>'), name);
            assert.ok(html.includes('data-channel-mode="shadow"'), `${name} plaque knows it is shadow`);
            assert.ok(html.includes('Talk through the live engines'));
            assert.ok(!html.includes('Book a free demo</a>'), `${name} sells a shadow channel`);
            // The generator used to promise Telegram alerts on every shadow
            // page. Shadow engines send nothing, so the strip, the icon, and
            // the channel-flavored headings all have to say engine instead.
            assert.ok(!html.includes('Alerts arrive in Telegram'), `${name} promises alerts it never sends`);
            assert.ok(!html.includes('fa-telegram'), `${name} wears a Telegram mark`);
            assert.ok(html.includes('This engine sends no alerts.'), name);
            assert.ok(html.includes(`How the ${name} engine runs in shadow`), name);
            assert.ok(html.includes('Latest shadow trade'), `${name} plaque labels itself`);
            assert.ok(!html.includes('Reading the ledger.'), `${name} shadow trades aren't in the ledger`);
        }
    });

    test(`${name}: FAQ schema matches the visible answers, links resolve`, () => {
        const visible = [...html.matchAll(/<details><summary>([^<]+)<\/summary><p>([^<]+)<\/p><\/details>/g)]
            .map((m) => [m[1], m[2]]);
        assert.ok(visible.length >= 2 && visible.length <= 4, `${name} FAQ count`);
        const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema\.org","@type":"FAQPage".*?)<\/script>/)[1]);
        assert.equal(ld.mainEntity.length, visible.length);
        for (const [q, a] of visible) {
            const entry = ld.mainEntity.find((e) => e.name === q.replaceAll('&amp;', '&'));
            assert.ok(entry, `${name} schema question missing: ${q}`);
        }
        // Related channels and guides resolve to real files.
        for (const m of html.matchAll(/href="([a-z]+-signal)"/g)) {
            assert.ok(existsSync(join(repoRoot, 'pages/signals', `${m[1]}.html`)), `${name} -> ${m[1]}`);
        }
        for (const m of html.matchAll(/href="\.\.\/(guides\/[a-z-]+)"/g)) {
            assert.ok(existsSync(join(repoRoot, 'pages', `${m[1]}.html`)), `${name} -> ${m[1]}`);
        }
        for (const m of html.matchAll(/href="\.\.\/\.\.\/briefings\/([a-z0-9-]+)\/"/g)) {
            assert.ok(existsSync(join(repoRoot, 'briefings', m[1], 'index.html')), `${name} -> briefing ${m[1]}`);
        }
        assert.ok(!/<strong>[A-Z]{2,5}<\/strong>/.test(html), `${name} related channel lost its link`);
    });
}

test('sizing shows a range with window and sample, or nothing', () => {
    const sizing = JSON.parse(read('scripts/signal-pages/data/sizing.json')).byTicker;
    for (const [t, html] of Object.entries(PAGES)) {
        if (sizing[t]) {
            assert.ok(sizing[t].n >= 3, t);
            assert.ok(html.includes(`holds ${sizing[t].n} recorded premiums`), t);
            assert.ok(html.includes('small, recent sample'), t);
        } else {
            assert.ok(!html.includes('recorded premiums for this channel'), `${t} sizes on a thin sample`);
        }
        assert.ok(!/average contract|typical contract costs \$/.test(html), `${t} bare average`);
    }
    // Shadow channels never size a contract nobody can buy.
    for (const t of TICKERS.filter((x) => status[x] !== 'live')) assert.ok(!sizing[t], t);
});

test('the hub separates live from shadow and links all twenty', () => {
    for (const t of TICKERS) {
        assert.ok(HUB.includes(`href="signals/${t.toLowerCase()}-signal"`), t);
    }
    const liveAt = HUB.indexOf('Trading live today');
    const shadowAt = HUB.indexOf('Not for sale');
    assert.ok(liveAt > -1 && shadowAt > liveAt, 'live first, shadow below its own heading');
    for (const t of TICKERS) {
        const at = HUB.indexOf(`href="signals/${t.toLowerCase()}-signal"`);
        assert.ok(status[t] === 'live' ? at < shadowAt : at > shadowAt, `${t} sits in the wrong list`);
    }
    assert.equal((HUB.match(/Shadow, not for sale/g) || []).length, 9, 'every shadow row labels itself');
    assert.ok(!HUB.includes('assets/logos/'), 'clean type, no blown-up favicons');
    assert.ok(!/\b(moomoo|yahoo|barchart)\b/i.test(HUB) && !HUB.includes('\u2014'));
});

test('nav keeps five live names and points at the hub', () => {
    const manifest = JSON.parse(read('assets/data/nav-manifest.json'));
    assert.deepEqual(manifest.stocks.map((s) => s.sym),
        ['SPY', 'META', 'AAPL', 'TSLA', 'AMZN', 'ALL CHANNELS']);
    assert.equal(manifest.stocks.at(-1).path, 'pages/signals');
    for (const s of manifest.stocks.slice(0, 5)) assert.equal(status[s.sym], 'live', s.sym);
    const sitemap = read('sitemap.xml');
    assert.ok(sitemap.includes('<loc>https://bcs.ad/pages/signals</loc>'));
    for (const t of TICKERS) assert.ok(sitemap.includes(`/pages/signals/${t.toLowerCase()}-signal<`), t);
});
// The upstream December 18th record-leak scan, kept whole when the
// twenty pages replaced the hand-built ones. Internal labels are
// uppercase tokens, so "the engine watches Tesla" stays fine while a
// status label fails. Record patterns need numbers, so earnings moves
// and CSS widths are not record numbers. Mirrors and the hub scan too.
const RECORD_LEAKS = [
    [/\bKEEP LIVE\b/, 'internal status label'],
    [/\bSTAY SHADOW\b/, 'internal status label'],
    [/\bWATCH\b/, 'internal status label'],
    [/\bverdict\b/i, 'internal assessment language'],
    [/\bstatus is\b/i, 'engine status in copy'],
    [/\d+ of \d+ trades\b/i, 'hand-typed trade count'],
    [/\d+(?:\.\d+)?\s*(?:percent|%) of (?:\w+ ){0,3}trades\b/i, 'hand-typed record percentage'],
    [/\blast[- ]20\b/i, 'last-20 record'],
    [/\bstreak\b/i, 'record streak'],
    [/\bbreakeven line\b/i, 'internal breakeven comparison'],
    [/\b(?:tp1|tp2|tp3|stop)_rate\b/i, 'internal record field'],
    [/sp-record|data-verdict|signal-page-verdicts/, 'record strip markup or loader'],
];

test('no internal status or hand-typed record on any page, mirror, or the hub', () => {
    const files = { 'pages/signals.html': HUB };
    for (const t of TICKERS) {
        files[`pages/signals/${t.toLowerCase()}-signal.html`] = PAGES[t];
        files[`pages/signals/${t.toLowerCase()}-signal/index.html`] =
            read(`pages/signals/${t.toLowerCase()}-signal/index.html`);
    }
    for (const [rel, html] of Object.entries(files)) {
        for (const [pattern, label] of RECORD_LEAKS) {
            const hit = html.match(pattern);
            assert.ok(!hit, `${rel}: ${label} leaked: ${hit && hit[0]}`);
        }
    }
});
