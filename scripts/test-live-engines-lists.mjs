// Live engines site representation (2026-11-26): CRM, SPCX, MSFT, GOOGL went
// live. Every hardcoded channel list on the track record and dashboard now
// carries all ten listed tickers (six original + four new). Pricing and the
// bundle stay at six channels, and the nav stays at six because no signal
// pages exist for the four yet. The four show with no trades until their
// first live closes land; nothing here invents or backfills numbers.
// (2026-11-28) The dashboard Signal Channels section now carries all twenty
// engine symbols: the ten listed plus the ten shadow-only tickers, so the
// AI scores have a card to sit on. The track record, the signal history,
// the backend feed, and the site copy stay at the ten listed tickers; the
// shadow rows show no live trades, only their AI call.
// (2026-11-30 / 2026-12-02) TSM went live Nov 30 and AMD Dec 2, so eleven
// engines are live. The Finnhub quote list and the channel-availability
// list carry both; the listed ten (track record, history, feed, copy) stay
// at ten until the two get signal pages and track-record cards.
// (2026-12-03) Hamza asked for the HISTORY filter to carry all the live
// ones: the history ALL_TICKERS and the ticker filter (select + pills)
// now carry all eleven live plus NVDA (twelve), matching the dashboard
// filter pills. The track record, feed, and copy stay at ten.
// (2026-12-18) Signum swapped NVDA for MSFT and stayed six. The bundle,
// the live fleet a Vigil member can pick from, and the channels a kick
// must remember are three different lists now, in one shared module,
// because one list doing all three jobs is what sold a shadow engine.
// The nav still names NVDA, and that is a different fact: it lists the
// signal pages that exist, and MSFT has none yet.
// No network, no browser. Source assertions plus vm/import checks of the
// pure modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { heroAccent } from '../assets/js/bd-hero.mjs';
import * as sectorFlow from '../assets/js/pages/sector-flow-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const ORIGINAL_SIX = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];
const SIGNUM_SIX = ['SPY', 'TSLA', 'META', 'AAPL', 'MSFT', 'AMZN'];
const LIVE_ELEVEN_ALL = ['SPY', 'TSLA', 'META', 'AAPL', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'AMD'];
const NEW_FOUR = ['CRM', 'SPCX', 'MSFT', 'GOOGL'];
const ALL_TEN = [...ORIGINAL_SIX, ...NEW_FOUR];
const SHADOW_TEN = ['TSM', 'BABA', 'NFLX', 'AMD', 'QQQ', 'AVGO', 'PLTR', 'COIN', 'JPM', 'ORCL'];
const ALL_TWENTY = [...ALL_TEN, ...SHADOW_TEN];
const NAMES = {
    CRM: 'Salesforce, Inc.',
    SPCX: 'SpaceX',
    MSFT: 'Microsoft Corporation',
    GOOGL: 'Alphabet Inc.',
    TSM: 'Taiwan Semiconductor',
    BABA: 'Alibaba Group',
    NFLX: 'Netflix, Inc.',
    AMD: 'Advanced Micro Devices',
    QQQ: 'Invesco QQQ Trust',
    AVGO: 'Broadcom Inc.',
    PLTR: 'Palantir Technologies',
    COIN: 'Coinbase Global, Inc.',
    JPM: 'JPMorgan Chase & Co.',
    ORCL: 'Oracle Corporation'
};
/* The proper company logo per symbol (assets/logos/). SVGs are the brand
 * marks from Wikimedia Commons; PNGs are the companies' own favicon marks.
 * AAPL's black apple is inverted to white by the img's inline filter. */
const LOGOS = {
    SPY: 'SPY.png', AAPL: 'AAPL.svg', AMZN: 'AMZN.png', META: 'META.svg',
    TSLA: 'TSLA.svg', NVDA: 'NVDA.png', CRM: 'CRM.svg', TSM: 'TSM.svg',
    BABA: 'BABA.png', GOOGL: 'GOOGL.svg', SPCX: 'SPCX.png', MSFT: 'MSFT.svg',
    NFLX: 'NFLX.svg', AMD: 'AMD.svg', QQQ: 'QQQ.png', AVGO: 'AVGO.png',
    PLTR: 'PLTR.png', COIN: 'COIN.png', JPM: 'JPM.png', ORCL: 'ORCL.png'
};

/* Pull a JS array literal of quoted strings out of source by its anchor. */
function stringList(src, anchor, label) {
    const at = src.indexOf(anchor);
    assert.notEqual(at, -1, label + ': anchor not found: ' + anchor);
    const open = src.indexOf('[', at);
    const close = src.indexOf(']', open);
    assert.notEqual(open, -1, label + ': no [ after anchor');
    assert.notEqual(close, -1, label + ': no ] after anchor');
    return src.slice(open + 1, close).split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

function assertTen(src, anchor, label) {
    assert.deepEqual(stringList(src, anchor, label), ALL_TEN, label);
}

function assertTwenty(src, anchor, label) {
    assert.deepEqual(stringList(src, anchor, label), ALL_TWENTY, label);
}

test('signal-channels: CHANNELS, icons, and names carry all twenty', () => {
    const src = read('assets/js/signal-channels.js');
    assertTwenty(src, 'var CHANNELS =', 'signal-channels CHANNELS');
    assert.match(src, /tight 20-up grid/, 'carousel comment says 20-up');
    for (const sym of NEW_FOUR) {
        assert.match(src, new RegExp(sym + ": '"), 'ICON_HTML has ' + sym);
        assert.ok(src.includes(sym + ": '" + NAMES[sym] + "'"), 'NAMES has ' + sym);
    }
    for (const sym of SHADOW_TEN) {
        assert.match(src, new RegExp(sym + ": '"), 'ICON_HTML has ' + sym);
        assert.ok(src.includes(sym + ": '" + NAMES[sym] + "'"), 'NAMES has ' + sym);
        assert.ok(src.includes(sym + ": '<div class=\"stock-ticker-icon\""), 'ICON_HTML entry for ' + sym);
        assert.ok(src.includes('/assets/logos/' + LOGOS[sym]), sym + ' logo is ' + LOGOS[sym]);
    }
    assert.ok(src.includes('/assets/logos/CRM.svg'), 'CRM icon is the Salesforce cloud logo');
    assert.ok(src.includes('/assets/logos/MSFT.svg'), 'MSFT icon is the Microsoft squares logo');
    assert.ok(src.includes('/assets/logos/GOOGL.svg'), 'GOOGL icon is the Google G logo');
    assert.ok(src.includes('/assets/logos/SPCX.png'), 'SPCX icon is the S&P logo');
    assert.doesNotMatch(src, /fab fa-/, 'no Font Awesome brand glyphs left in the channel icons');
    assert.doesNotMatch(src, /assets\/icons\/(chip|cart|live|performance|robot|swap|landmark|layers|trend-chart)\.svg/, 'no BCS stand-in icons left in the channel icons');
    for (const sym of ORIGINAL_SIX) assert.ok(src.includes(sym + ': '), 'original ' + sym + ' still present');
});

test('channel logos: all twenty files exist under assets/logos/ and are real images', () => {
    for (const sym of ALL_TWENTY) {
        const rel = 'assets/logos/' + LOGOS[sym];
        const buf = fs.readFileSync(path.join(root, rel));
        assert.ok(buf.length > 100, sym + ' logo is not empty: ' + rel);
        if (rel.endsWith('.svg')) {
            const head = buf.toString('utf8', 0, 400).toLowerCase();
            assert.ok(head.includes('<svg'), sym + ' logo is an SVG: ' + rel);
        } else {
            assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], sym + ' logo is a PNG: ' + rel);
        }
    }
    const css = read('assets/css/signal-channels.css');
    assert.match(css, /\.sc2-card-head \.stock-ticker-icon \{\s*display: flex;/, 'channel icon box is shown on the card head');
    assert.match(css, /\.sc2-card-head \.stock-ticker-icon \.sc2-logo \{\s*width: 22px;\s*height: 22px;\s*object-fit: contain;/, 'logo sizes at 22px inside the box');
});

test('dashboard.js: SC_CHANNELS carries all twenty; guides stay six', () => {
    const src = read('assets/js/pages/dashboard.js');
    assertTwenty(src, 'var SC_CHANNELS =', 'dashboard SC_CHANNELS');
    assert.match(src, /window\.channelHasGuides = function \(ticker\) \{\s*return !!GUIDES\[ticker\];/, 'channelHasGuides helper exposed');
    for (const sym of NEW_FOUR) assert.doesNotMatch(src, new RegExp('^\\s*' + sym + ': \\{', 'm'), 'no guide content for ' + sym);
    for (const sym of SHADOW_TEN) assert.doesNotMatch(src, new RegExp('^\\s*' + sym + ': \\{', 'm'), 'no guide content for ' + sym);
});

test('dashboard.js: channelHasGuides is true for the six, false for the other fourteen', () => {
    const src = read('assets/js/pages/dashboard.js');
    const sandbox = {
        window: {},
        document: { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
        setInterval() {}, setTimeout() {}, console
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    assert.equal(typeof sandbox.window.channelHasGuides, 'function', 'helper is defined');
    for (const sym of ORIGINAL_SIX) assert.equal(sandbox.window.channelHasGuides(sym), true, sym + ' has guides');
    for (const sym of NEW_FOUR) assert.equal(sandbox.window.channelHasGuides(sym), false, sym + ' has no guides');
    for (const sym of SHADOW_TEN) assert.equal(sandbox.window.channelHasGuides(sym), false, sym + ' has no guides');
});

test('signal-channels: View Guide button hides on channels without guides', () => {
    const src = read('assets/js/signal-channels.js');
    assert.match(src, /global\.channelHasGuides\(row\.dataset\.ticker\)/, 'selectChannel consults channelHasGuides');
    assert.match(src, /guideBtn\.style\.display = hasGuides \? '' : 'none'/, 'button hides when no guides');
});

test('dashboard renders one compact ticker tape, not the legacy card grid', () => {
    const src = read('dashboard.html');
    const workspace = read('assets/js/pages/dashboard-workspace.mjs');
    const logos = read('assets/js/pages/dashboard-ui.mjs');
    assert.doesNotMatch(src, /stock-row|card-stocks/);
    assert.match(src, /id="db-watch-list"/);
    // (2026-12-19) The tape reads the generated roster and puts the
    // member's engines first, so there is no list left in the workspace
    // to pin. NVDA left the member tape with the shadow demotion; staff
    // and a legacy pick still get it through the access answer.
    assert.match(workspace, /LIVE_TICKERS,lockedEngineOffer/, 'tape reads the shared roster');
    assert.doesNotMatch(workspace, /const symbols=\[/, 'tape keeps no private list');
    const tickers = stringList(read('assets/js/tickers.js'), 'LIVE_TICKERS =', 'browser roster');
    for (const sym of LIVE_ELEVEN_ALL) {
        assert.ok(tickers.includes(sym), sym + ' is present');
        assert.match(logos, new RegExp(sym + ":'[^']+\\.(svg|png)'"));
    }
});

test('dashboard-app.js: ticker bar and filter pills carry the four', () => {
    const src = read('assets/js/pages/dashboard-app.js');
    const bar = stringList(src, 'const TICKERS', 'dashboard ticker bar');
    assert.equal(bar.length, 14, 'ticker bar is 14 (11 live + NVDA + AVGO + BRK.B)');
    for (const sym of NEW_FOUR) assert.ok(bar.includes(sym), 'ticker bar has ' + sym);
    assert.ok(bar.includes('AMD'), 'ticker bar has AMD');
    assert.deepEqual(stringList(src, 'const tickers =', 'dashboard filter pills'), [...ALL_TEN, 'TSM', 'AMD'], 'dashboard filter pills');
});

test('dashboard-app.js: Finnhub quote list covers every live engine, AMD included', () => {
    /* TSM went live Nov 30 and fired its first live signal Dec 1, but the
     * Finnhub list still ended at SPCX, so window.bcsLiveQuotes never had
     * TSM: the card showed a dash for the current price and the contract
     * value fell through to "Live quote unavailable". AMD went live Dec 2
     * with the same gap. The list carries the eleven live engines plus the
     * shadow extras it already had. */
    const LIVE_ELEVEN = ['SPY', 'TSLA', 'META', 'AAPL', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'AMD'];
    const src = read('assets/js/pages/dashboard-app.js');
    const bar = stringList(src, 'const TICKERS', 'dashboard Finnhub list');
    for (const sym of LIVE_ELEVEN) assert.ok(bar.includes(sym), 'Finnhub list has live engine ' + sym);
});

test('track-record: per-ticker cards carry the eleven live, no shadow NVDA', () => {
    // December 26th, 2026 numbers honesty: NVDA is shadow, so it leaves
    // the card order; a ticker with terminal rows still appears dynamically.
    assert.deepEqual(stringList(read('assets/js/pages/track-record-app.js'), 'const TR_BT_ORDER =', 'track-record TR_BT_ORDER'),
        ['SPY', 'TSLA', 'META', 'AAPL', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'AMD']);
});

test('signal-history: filter and styles carry all live', () => {
    const src = read('assets/js/pages/signal-history-app.js');
    assert.deepEqual(stringList(src, 'const ALL_TICKERS =', 'history ALL_TICKERS'), [...ALL_TEN, 'TSM', 'AMD'], 'history ALL_TICKERS');
    for (const sym of [...NEW_FOUR, 'TSM', 'AMD']) assert.match(src, new RegExp(sym + ':\\s*\\{ bg:'), 'history STOCK_STYLES has ' + sym);
    const html = read('trade-desk.html');
    for (const sym of [...ALL_TEN, 'TSM', 'AMD']) {
        assert.ok(html.includes('<option value="' + sym + '">' + sym + '</option>'), 'history filter select has ' + sym);
        assert.ok(html.includes('data-ticker="' + sym + '"'), 'history filter pill has ' + sym);
    }
    const css = read('assets/css/pages/signal-history.css');
    for (const sym of [...NEW_FOUR, 'TSM', 'AMD']) {
        assert.ok(css.includes('.hfc-dot.' + sym.toLowerCase()), 'history filter dot has ' + sym);
        assert.ok(css.includes('.hfc-pill.t-' + sym.toLowerCase() + '.active'), 'history filter pill active has ' + sym);
    }
});

test('backend-signals: feed list, styles, and search names carry all ten', () => {
    const src = read('assets/js/backend-signals.js');
    assertTen(src, 'const TICKERS =', 'backend TICKERS');
    for (const sym of NEW_FOUR) {
        assert.match(src, new RegExp(sym + ':\\s*\\{ bg:.*color:.*top:'), 'STOCK_STYLES has ' + sym);
        assert.match(src, new RegExp(sym + ":\\s*\\['" + NAMES[sym].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'"), 'search aliases has ' + sym);
    }
});

test('signal-chart: per-ticker styles mirror the feed for all ten', () => {
    const src = read('assets/js/signal-chart.js');
    for (const sym of NEW_FOUR) assert.match(src, new RegExp(sym + ':\\s*\\{ bg:.*color:'), 'chart STOCK_STYLES has ' + sym);
});

test('briefing hero: the four get their own accent, unknown stays gold', () => {
    assert.equal(heroAccent({ tickers: ['CRM'], slug: 'desk' }), '#5b8fd8', 'CRM accent');
    assert.equal(heroAccent({ tickers: ['SPCX'], slug: 'desk' }), '#b39ddb', 'SPCX accent');
    assert.equal(heroAccent({ tickers: ['MSFT'], slug: 'desk' }), '#8ecae6', 'MSFT accent');
    assert.equal(heroAccent({ tickers: ['GOOGL'], slug: 'desk' }), '#e8c96a', 'GOOGL accent');
    assert.equal(heroAccent({ tickers: ['GME'], slug: 'desk' }), '#b3a17d', 'unknown ticker falls back to gold');
});

test('sector flow: the four map to their sector ETFs', () => {
    assert.equal(sectorFlow.tickerSectorEtf('CRM'), 'XLK', 'CRM is tech');
    assert.equal(sectorFlow.tickerSectorEtf('MSFT'), 'XLK', 'MSFT is tech');
    assert.equal(sectorFlow.tickerSectorEtf('GOOGL'), 'XLC', 'GOOGL is communication services');
    assert.equal(sectorFlow.tickerSectorEtf('SPCX'), sectorFlow.BROAD_MARKET_KEY, 'SPCX is the broad-market lane');
    assert.equal(sectorFlow.tickerSectorEtf('SPY'), sectorFlow.BROAD_MARKET_KEY, 'SPY still broad-market');
});

test('dashboard-v2: watchlist carries all ten', () => {
    const src = read('assets/js/pages/dashboard-v2-app.js');
    const syms = [...src.matchAll(/\{ sym: '([A-Z]+)', name: '([^']+)' \}/g)];
    assert.deepEqual(syms.map((m) => m[1]), ['ALL', ...['AAPL', 'AMZN', 'CRM', 'GOOGL', 'META', 'MSFT', 'NVDA', 'SPCX', 'SPY', 'TSLA']], 'v2 tickers');
    for (const sym of NEW_FOUR) assert.ok(syms.some((m) => m[1] === sym && m[2] === NAMES[sym]), 'v2 name for ' + sym);
    assert.match(read('dashboard-v2.html'), /<small>10 tickers<\/small>/, 'v2 watchlist label says 10 tickers');
});

test('planner and journal: ticker colors carry the four', () => {
    for (const rel of ['assets/js/pages/trade-planner-app.js', 'assets/js/pages/trading-journal-app.js']) {
        const src = read(rel);
        for (const sym of NEW_FOUR) assert.match(src, new RegExp(sym + ": '" + sym.toLowerCase() + "'"), rel + ' has ' + sym);
    }
    for (const [rel, cls] of [['assets/css/pages/trade-planner.css', 'plan-ticker-icon'], ['assets/css/pages/trading-journal.css', 'trade-ticker-icon']]) {
        const src = read(rel);
        for (const sym of NEW_FOUR) assert.match(src, new RegExp('\\.' + cls + '\\.' + sym.toLowerCase() + ' '), rel + ' has .' + sym.toLowerCase());
    }
});

test('site copy: coverage lists name all ten', () => {
    assert.match(read('about.html'), /Scheduled alerts expand across SPY, TSLA, NVDA, META, AMZN, AAPL, CRM, SPCX, MSFT, and GOOGL\./, 'about page lists all ten');
    for (const rel of ['about/due-diligence.html', 'about/due-diligence/index.html']) {
        assert.match(read(rel), /for SPY, AAPL, AMZN, META, TSLA, MSFT, CRM, TSM, GOOGL, AMD, and SpaceX \(SPCX\) with contract details/, rel + ' JSON-LD lists all eleven live');
    }
    const admin = read('assets/js/pages/admin-app.js');
    // (2026-12-18 FAQ) The admin FAQ seed carries the nineteen current
    // answers, not the old twelve. It lives in the FAQ seed and nowhere
    // else: the branch first dropped it into the roadmap milestone seed,
    // whose insert wants label/status/features, and this test is what
    // caught the swap.
    const faqSeed = admin.slice(admin.indexOf('faqSeedDefaultsBtn'));
    assert.match(faqSeed, /Signum covers SPY, AAPL, TSLA, META, MSFT, and AMZN\./, 'FAQ intro names Signum as sold');
    assert.match(faqSeed, /Signum covers six: SPY, AAPL, TSLA, META, MSFT, and AMZN\./, 'FAQ coverage answer names the same six');
    assert.equal((faqSeed.match(/\{ category: '/g) || []).length, 19, 'FAQ seed is nineteen answers');
    assert.match(faqSeed, /category: 'duediligence'/, 'FAQ seed carries Risk and Due Diligence');
    assert.doesNotMatch(faqSeed, /TD Ameritrade|4 to 7 high-quality|NVDA/, 'FAQ seed carries no stale quota, broker, or shadow engine');
    assert.match(read('docs/runbooks/subscription-lifecycle-telegram-setup.md'), /SPY, TSLA, META, AAPL, AMZN, CRM, SPCX, MSFT, GOOGL, TSM, AMD,\s*\n?\s*and NVDA/, 'runbook names every channel the bot needs rights in');
});

test('guards: pricing and bundle stay at six, nav points at the channel hub', () => {
    for (const rel of ['pricing.html', 'pricing/index.html']) {
        const page = read(rel);
        // Vigil / Signum / Oculus, Signal Engines rather than chat rooms.
        // Checkout lives in the sheet now, so the cards carry buttons and
        // the PayPal links sit in the sheet script, keyed by plan id.
        assert.match(page, /Signum covers SPY, AAPL, TSLA, META, MSFT and AMZN/, rel);
        // Rank's meta (December 21st, 2026) names the three plans and
        // prices instead of the six, since Oculus covers every live engine.
        assert.match(page, /Founding lifetime pricing for Blue Chip Signals, capped at 100 members: Vigil \$1,995, Signum \$4,995, and Oculus \$7,995 before annual rates apply\./, rel + ' meta description names the three plans');
        assert.doesNotMatch(page, /Signum covers[^<]*NVDA/, rel + ' never sells the shadow engine');
        const single = page.match(/<article[^>]*id="single"[^>]*>([\s\S]*?)<\/article>/)?.[1];
        assert.match(single, /Vigil/);
        assert.match(single, /One Signal Engine/);
        const bundle = page.match(/<article[^>]*id="bundle"[^>]*>([\s\S]*?)<\/article>/)?.[1];
        assert.match(bundle, /Signum/);
        assert.match(bundle, /Six Signal Engines/);
        assert.doesNotMatch(bundle, /buy\.stripe\.com/);
        assert.match(page, /single: 'https:\/\/www\.paypal\.com\/ncp\/payment\/M8EFBDUFM3L8N'/, rel);
        assert.match(page, /bundle: 'https:\/\/www\.paypal\.com\/ncp\/payment\/WQBC88N644RCU'/, rel);
        // Oculus went on sale December 19th, 2026 at $7,995 for every
        // live engine, eleven that day. The card sells through the same
        // sheet as the others, and it carries no PayPal link, because
        // no Oculus PayPal link exists and inventing one would strand
        // a buyer. Nothing planned or coming soon survives on a card
        // people can buy.
        const oculus = page.match(/<article[^>]*id="oculus"[^>]*>([\s\S]*?)<\/article>/)?.[1];
        // The cards double as checkout summaries. Together their ticker
        // lists must cover the live roster without selling a shadow name.
        // Later December 23rd, 2026, his follow-up: Signum got the same
        // logo ticker with its six, and Vigil flips all eleven icons
        // through one spot at the top center of its card. Same guard
        // shape as Oculus below: plain line in data-included for the
        // checkout sheet, logos exactly the roster they sell.
        const bundleIncluded = bundle.match(/data-included="([^"]+)"/)?.[1] || '';
        assert.deepEqual((bundleIncluded.match(/\b[A-Z]{2,5}\b/g) || []).sort(),
            [...SIGNUM_SIX].sort(), rel + ' Signum roster in the checkout line');
        const bundleLogos = [...bundle.matchAll(/assets\/logos\/([A-Z]+)\./g)].map(m => m[1]);
        assert.equal(bundleLogos.length, SIGNUM_SIX.length * 2,
            rel + ' Signum ticker holds the six twice for the loop');
        assert.deepEqual([...new Set(bundleLogos)].sort(), [...SIGNUM_SIX].sort(),
            rel + ' Signum ticker logos are the six');
        const vigilLogos = [...single.matchAll(/assets\/logos\/([A-Z]+)\./g)].map(m => m[1]);
        assert.deepEqual([...vigilLogos].sort(), [...LIVE_ELEVEN_ALL].sort(),
            rel + ' Vigil flip carries the live eleven, once each');
        // December 23rd, 2026: the Oculus additions line became a logo
        // ticker of all eleven live engines, scrolling right to left.
        // The plain additions line survives in data-included, which is
        // what the checkout summary reads, and the ticker itself must
        // carry exactly the live eleven, no shadow name, each logo once
        // per set (the set repeats for the seamless loop).
        const included = oculus.match(/data-included="Signum \+ ([^"]+)"/)?.[1] || '';
        assert.deepEqual((included.match(/\b[A-Z]{2,5}\b/g) || []).sort(),
            LIVE_ELEVEN_ALL.filter(t => !SIGNUM_SIX.includes(t)).sort(),
            rel + ' Oculus additions in the checkout line');
        const tickerLogos = [...oculus.matchAll(/assets\/logos\/([A-Z]+)\./g)].map(m => m[1]);
        assert.equal(tickerLogos.length, LIVE_ELEVEN_ALL.length * 2,
            rel + ' ticker holds the roster twice for the loop');
        assert.deepEqual([...new Set(tickerLogos)].sort(), [...LIVE_ELEVEN_ALL].sort(),
            rel + ' ticker logos are the live eleven');
        assert.match(oculus, /Oculus/);
        assert.match(oculus, /Every live Signal Engine, 11 today/);
        assert.match(oculus, /\$7,995/);
        assert.match(oculus, /class="pr-action pr-plan-cta"/, 'smoke selector on the paid card');
        assert.doesNotMatch(oculus, /buy\.stripe\.com|paypal\.com|Coming soon|planned|Preview only|Proposed/);
        assert.doesNotMatch(page, /12 planned|twelve engines|12-engine|Oculus is planned|oculus: 'https:\/\/www\.paypal\.com/);
        assert.match(page, /\['single', 'bundle', 'oculus'\]/, 'sheet opens for all three');
        assert.match(page, /oculus: 'Oculus'/, 'return landing knows the plan');
        // Shortcut amounts match the cards they jump to.
        for (const [id, price] of [['single', '$1,995'], ['bundle', '$4,995'], ['oculus', '$7,995']]) {
            assert.ok(page.includes(`href="#${id}"`), id + ' shortcut');
            assert.ok(page.match(new RegExp(`href="#${id}"[^<]*<strong>\\${price}</strong>`)), id + ' shortcut price');
        }
    }
    const admin = read('assets/js/pages/admin-app.js');
    assert.match(admin, /name: '6 Live Signal Channels',  desc: 'SPY, AAPL, TSLA, META, NVDA & AMZN with entry & exit signals\.'/, 'admin milestone stays 6 Live Signal Channels');
    // (2026-12-19) Admin grants Signum from the generated roster now, so
    // there is no private list left to compare. The roster itself is
    // pinned to tickers.ts in test-channel-access.
    assert.match(admin, /const channels = plan === 'full'\s*\n?\s*\? \[\.\.\.LIVE_TICKERS\]\s*\n?\s*: plan === 'bundle'\s*\n?\s*\? \[\.\.\.SIGNUM_TICKERS\]/, 'admin bundle grant is Signum as sold');
    const manifest = JSON.parse(read('assets/data/nav-manifest.json'));
    // 2026-12-18: all twenty channels have pages, so the dropdown keeps
    // five live names and points at the hub. NVDA left the menu when it
    // went back to shadow, and twenty links were never the answer.
    assert.deepEqual(manifest.stocks.map((s) => s.sym),
        ['SPY', 'META', 'AAPL', 'TSLA', 'AMZN', 'ALL CHANNELS'], 'nav is five live names plus the hub');
    assert.equal(manifest.stocks.at(-1).path, 'pages/signals');
});

test('entitlement roster: one module, three lists, no private copies', () => {
    const tickers = read('supabase/functions/_shared/tickers.ts');
    assert.deepEqual(stringList(tickers, 'export const LIVE_TICKERS =', 'LIVE_TICKERS'), LIVE_ELEVEN_ALL);
    assert.deepEqual(stringList(tickers, 'export const SIGNUM_TICKERS =', 'SIGNUM_TICKERS'), SIGNUM_SIX);
    assert.match(tickers, /CHANNEL_TICKERS = \[\.\.\.LIVE_TICKERS, "NVDA"\]/, 'kick memory keeps NVDA');

    // The bug was copies. Six files carried their own six-ticker list, so
    // no single edit could ever move the roster whole.
    const readers = [
        'supabase/functions/_shared/telegram.ts',
        'supabase/functions/_shared/entitlements.ts',
        'supabase/functions/_shared/stripe.ts',
        'supabase/functions/_shared/checkout.ts',
        'supabase/functions/member-onboarding/index.ts',
        'supabase/functions/admin-create-member/index.ts',
        'supabase/functions/telegram-bot/index.ts',
        'supabase/functions/stripe-lifecycle/index.ts',
        'supabase/functions/send-test-welcome-email/index.ts'
    ];
    for (const rel of readers) {
        const src = read(rel);
        assert.doesNotMatch(src, /SUPPORTED_TICKERS = \[/, rel + ' keeps no private roster');
        assert.doesNotMatch(src, /"SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"/, rel + ' carries no old six');
    }

    const onboarding = read('supabase/functions/member-onboarding/index.ts');
    // Invites are minted by the bot now. A static link coming back into any
    // function would forward forever and answer to nobody, so the guard is
    // an absence, with the mint itself pinned where it lives.
    for (const rel of readers) {
        assert.doesNotMatch(read(rel), /Deno\.env\.get\(`TELEGRAM_INVITE_/, rel + ' reads no static invite link');
    }
    assert.match(read('supabase/functions/_shared/telegram.ts'), /createChatInviteLink/, 'the bot mints invites');
    assert.match(read('supabase/functions/_shared/telegram.ts'), /member_limit: 1/, 'a minted invite works once');
    assert.match(onboarding, /if \(plan === "bundle"\) \{\s*allowedTickers = \[\.\.\.SIGNUM_TICKERS\];/, 'the plan decides the bundle over a stale row');
    assert.match(onboarding, /normalizeLiveTicker\(params\.selectedTicker\)/, 'a fresh Vigil selection must be live');

    // The dropdowns a member and an admin actually pick from.
    const options = (html, id) => {
        const at = html.indexOf('id="' + id + '"');
        assert.notEqual(at, -1, id + ' select exists');
        const block = html.slice(at, html.indexOf('</select>', at));
        return [...block.matchAll(/<option value="([A-Z.]+)"/g)].map((m) => m[1]);
    };
    assert.deepEqual(options(read('welcome-setup.html'), 'singleChannelTicker'), LIVE_ELEVEN_ALL, 'Vigil setup offers the live fleet');
    const admin = read('admin.html');
    assert.deepEqual(options(admin, 'addTicker'), LIVE_ELEVEN_ALL, 'admin create offers the live fleet');
    assert.deepEqual(options(admin, 'editTicker'), [...LIVE_ELEVEN_ALL, 'NVDA'], 'admin edit keeps NVDA so an old row is not wiped by opening it');
});
