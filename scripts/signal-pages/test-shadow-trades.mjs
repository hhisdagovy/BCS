/* Shadow plaque tests, run against the committed snapshot on purpose.
 *
 * Most shell tests use synthetic fixtures so a copy edit can't break a
 * guarantee. These are the opposite: the guarantee is about the nine real
 * trades and the shape a publisher will keep feeding, so the file on disk
 * is the fixture. A refresh that changes the trades should still pass
 * everything except the dated facts, and those are written to fail loudly
 * and get updated with the snapshot rather than quietly going stale.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateShadowSnapshot, validateShadowTrade } from './shadow-trades.mjs';
import { applyStatusOverrides, loadStatusOverrides } from './status.mjs';
import { loadStatus, renderPage } from './generate.mjs';
import { validateStatus } from './validate.mjs';
import {
    shadowTradeModel, parseShadowTrade, quietCopy, tradeModel, barDates, tradeNotes, premiumLabel,
} from '../../assets/js/signal-latest-trade.mjs';

const snapshot = JSON.parse(readFileSync(new URL('./data/shadow-trades.json', import.meta.url), 'utf8'));
const status = applyStatusOverrides(loadStatus(), loadStatusOverrides());
const shadowSymbols = Object.entries(status.modeByTicker)
    .filter(([, m]) => m !== 'live').map(([t]) => t).sort();
const model = (t) => shadowTradeModel(snapshot.byTicker[t], snapshot.snapshotAt);

test('the snapshot covers every shadow symbol and no live one', () => {
    assert.deepEqual(validateShadowSnapshot(snapshot, { modeByTicker: status.modeByTicker }), []);
    assert.deepEqual(Object.keys(snapshot.byTicker).sort(), shadowSymbols);
    assert.equal(shadowSymbols.length, 9);
    // Latest means latest. Five of the December 18th nine lost money, and
    // a snapshot that suddenly shows nine winners has been curated.
    const losses = Object.values(snapshot.byTicker).filter((t) => t.perContract < 0);
    assert.equal(losses.length, 5);
});

test('NVDA shows the main engine in December, never the September live trade', () => {
    const m = model('NVDA');
    assert.equal(m.setup, 'Put Momentum');
    assert.equal(m.contract, '$123 Put');
    assert.equal(m.closedDate, 'December 16th');
    assert.equal(m.events[0].when, '12:20 PM ET');
    assert.equal(m.percent, '−27.6%');
    assert.equal(m.perContract, '−$117.50 per contract');
    assert.ok(!/September|Reversal/.test(JSON.stringify(m)));
    // The runtime can't reach the live sources from a shadow page at all.
    // A missing snapshot becomes the quiet state, not a database query that
    // finds the September put reversal again.
    const js = readFileSync(new URL('../../assets/js/signal-latest-trade.mjs', import.meta.url), 'utf8');
    const shadowBranch = js.slice(js.indexOf("if (mode === 'shadow') {", js.indexOf('async function fill')));
    const branch = shadowBranch.slice(0, shadowBranch.indexOf('return;'));
    assert.ok(branch.includes('parseShadowTrade') && branch.includes('renderPlaqueQuiet'));
    assert.ok(!/loadLatest\(|databaseRows\(|snapshotRows\(/.test(branch), branch);
    assert.ok(!js.includes('went back to shadow'), 'the old live-trade note is gone');
});

test('every shadow plaque names shadow, the quotes, and the snapshot date', () => {
    for (const t of shadowSymbols) {
        const m = model(t);
        assert.equal(m.kicker, 'Latest shadow trade', t);
        assert.match(m.framing, /isn't for sale and doesn't send alerts/, t);
        assert.match(m.framing, /most recent one it closed, win or lose/, t);
        assert.ok(m.notes.some((n) => /recorded quotes, not fills, and nobody traded this one/.test(n)), t);
        assert.match(m.sourceLine, /Snapshot taken December 18th, 2026\./, t);
        assert.match(m.lineSourceLine, new RegExp(`The line is ${t} minute by minute`), t);
        assert.equal(m.events[0].name, 'Shadow entry', t);
        assert.ok(!/Signal sent|filled|executed|realized|moomoo|yahoo|barchart/i.test(JSON.stringify(m)), t);
        // The real minute line is reachable for these dates, and recorded
        // points stay the fallback because both premiums are present.
        assert.ok(m.hasChart && m.points.length === 2, t);
        assert.ok(barDates(m.openedMs, m.closedMs).length >= 2, t);
    }
});

test('COIN labels its estimate and prints no target premiums anywhere', () => {
    const m = model('COIN');
    assert.ok(m.notes.includes('The exit premium is an estimate from the wide quote recorded at exit, '
        + 'not a clean midpoint. Everything else in the trade was recorded as it happened.'));
    // The figure keeps its own marker on the line, so the reader doesn't
    // need the foot of the page to learn the number wasn't clean.
    assert.equal(premiumLabel(m.events[1]), '$7.475 est.');
    assert.equal(premiumLabel(m.events[0]), m.events[0].premium);
    assert.equal(m.events[1].premium, '$7.475');
    assert.equal(m.perContract, '+$290.00 per contract');
    // The TP2 premium was a last traded price and the TP1 premium isn't the
    // plaque's business either. Neither number exists in the snapshot.
    const raw = JSON.stringify(snapshot.byTicker.COIN);
    assert.ok(!raw.includes('12.98') && !raw.includes('7.6'));
    for (const t of shadowSymbols.filter((x) => x !== 'COIN')) {
        assert.ok(!model(t).notes.some((n) => /estimate/.test(n)), `${t} shouldn't carry an estimate label`);
    }
    // The label follows the kind, not the symbol, so the next wide quote
    // gets it without anyone remembering to add a special case.
    const wide = shadowTradeModel({ ...snapshot.byTicker.JPM, exitPremiumKind: 'estimate_midpoint' }, snapshot.snapshotAt);
    assert.match(wide.notes[0], /exit premium is an estimate/);
});

test('no checkmarks and no hit claims, shadow or live', () => {
    for (const t of shadowSymbols) {
        const m = model(t);
        assert.equal(m.events.length, 2, t);
        assert.ok(!/TP1|TP2|✓|✔|☑|reached/.test(JSON.stringify(
            { events: m.events, outcome: m.outcome, points: m.points.map((p) => p.short) })), t);
        assert.match(m.plan.text, /^Plan at entry: stop \$/, t);
        assert.match(m.plan.note, /not a claim that price reached them/, t);
    }
    // The four trades whose first-target stamp never reached the printed
    // target read as what they were: a plan, an entry, and an exit.
    assert.equal(model('NVDA').outcome, 'Trailing stop');
    assert.equal(model('BABA').outcome, 'Force closed');
    assert.equal(model('PLTR').outcome, 'Force closed');
    assert.equal(model('COIN').outcome, 'Trailing stop');
    assert.equal(model('AVGO').outcome, 'Final target exit');
    assert.equal(model('JPM').duration, '10 min');
    // Live, with the stamps right there in the row.
    const live = tradeModel({
        stock: 'SPCX', contract_type: 'Call', signal_title: 'Call Momentum', status: 'Closed',
        strike: 145, expiration: '2026-12-18', timestamp: '2026-12-15T15:00:00Z',
        closed_at: '2026-12-16T19:20:25Z', exit_reason: 'Trailing Stop Hit',
        price: 147.5, exit_price: 148.1, entry_premium_real: 4, exit_premium: 4.5,
        entry_premium_source: 'midpoint', exit_premium_source: 'midpoint',
        entry_premium_origin: 'moomoo_live',
        tp1_at: '2026-12-16T15:00:00Z', tp1_price: 149.27, tp1_premium: 6, tp1_premium_source: 'midpoint',
        tp2_at: '2026-12-16T15:00:00Z', tp2_price: 149.27, tp2_premium: 6, tp2_premium_source: 'midpoint',
        play_stop: 146.96, play_tp1: 148.76, play_tp2: 149.56, play_tp3: 151.06,
    }, 'SPCX');
    assert.equal(live.outcome, 'Trailing stop');
    assert.deepEqual(live.events.map((e) => e.name), ['Signal sent', 'Trailing stop hit']);
    assert.ok(!/TP1|TP2|✓|reached/.test(JSON.stringify(live.events) + live.outcome));
    assert.equal(live.plan.text, 'Plan at entry: stop $146.96, targets $148.76, $149.56 and $151.06.');
    const js = readFileSync(new URL('../../assets/js/signal-latest-trade.mjs', import.meta.url), 'utf8');
    assert.ok(!/tp1_at|tp2_at|tp1_price|tp2_price|tp1_premium|tp2_premium/.test(js),
        'the touch stamps aren\'t even requested');
});

test('the allowlist rejects internal fields and broken arithmetic', () => {
    const good = snapshot.byTicker.NVDA;
    assert.deepEqual(validateShadowTrade(good, 'NVDA'), []);
    for (const extra of [{ rsi: 61 }, { tp1At: 'x' }, { tp1Premium: 5.625 }, { vendor: 'x' },
        { scanMinutes: 10 }, { plan: { ...good.plan, buffer: 0.5 } }]) {
        assert.ok(validateShadowTrade({ ...good, ...extra }, 'NVDA').length, JSON.stringify(extra));
    }
    assert.match(validateShadowTrade({ ...good, perContract: 50 }, 'NVDA')[0], /doesn't match the premiums/);
    assert.match(validateShadowTrade({ ...good, exitPremiumKind: 'bs_model' }, 'NVDA')[0], /isn't printable/);
    assert.match(validateShadowTrade({ ...good, entryAt: '2026-12-15T12:20:32' }, 'NVDA')[0], /offset/);
    assert.match(validateShadowTrade({ ...good, plan: { stop: 120, tp1: 130, tp2: 127, tp3: 125 } }, 'NVDA')[0],
        /right sides/);
    // A symbol that went live fails the whole snapshot, because its plaque
    // belongs to the public ledger now.
    const promoted = { ...status.modeByTicker, QQQ: 'live' };
    assert.match(validateShadowSnapshot(snapshot, { modeByTicker: promoted })[0], /QQQ: channel is live/);
    // A missing symbol isn't an error. Forcing a trade into existence is the
    // pressure this file shouldn't create.
    const partial = { ...snapshot, byTicker: { NVDA: good } };
    assert.deepEqual(validateShadowSnapshot(partial, { modeByTicker: status.modeByTicker }), []);
});

test('the quiet state says the snapshot holds nothing yet, and borrows nothing', () => {
    const copy = quietCopy(true, 'shadow');
    assert.equal(copy.kicker, 'Latest shadow trade');
    assert.equal(copy.title, 'No shadow trade stands here yet.');
    assert.match(copy.body, /isn't for sale and doesn't send alerts/);
    assert.match(copy.body, /snapshot behind this page holds no closed trade/);
    assert.match(copy.body, /recorded quotes rather than fills/);
    assert.equal(parseShadowTrade(null, 'NVDA'), null);
    assert.equal(parseShadowTrade('not json', 'NVDA'), null);
    assert.equal(parseShadowTrade(JSON.stringify({ snapshotAt: snapshot.snapshotAt, trade: snapshot.byTicker.COIN }), 'NVDA'), null);
    assert.ok(parseShadowTrade(JSON.stringify({ snapshotAt: snapshot.snapshotAt, trade: snapshot.byTicker.NVDA }), 'NVDA'));
});

test('BABA reads as observation, the source value stays, and NVDA keeps its demotion', () => {
    const raw = loadStatus();
    assert.equal(raw.modeByTicker.BABA, 'demoted', 'status.json still says what production said');
    assert.equal(status.modeByTicker.BABA, 'shadow_only');
    assert.equal(status.modeByTicker.NVDA, 'demoted');
    assert.deepEqual(status.discrepancies.map((d) => d.ticker), ['BABA']);
    // An override only applies to the value it was written for.
    assert.throws(() => applyStatusOverrides(
        { modeByTicker: { ...raw.modeByTicker, BABA: 'live' } }, loadStatusOverrides()), /Review data\/status-overrides/);
    const content = (body) => ({
        ticker: 'BABA', name: 'Alibaba',
        modules: { shadow: { title: 'In shadow', body } },
    });
    assert.ok(validateStatus(content('Alibaba was demoted, and the engine runs in shadow now.'), 'shadow_only')
        .some((e) => /demotion the record doesn't support/.test(e)));
    assert.deepEqual(validateStatus(
        content('No demotion is on record for Alibaba. The engine runs in shadow while the name proves itself.'),
        'shadow_only'), []);
    // Pointing at Nvidia's real demotion from another shadow page is fine.
    assert.deepEqual(validateStatus({
        ticker: 'AVGO', name: 'Broadcom',
        modules: { shadow: { title: 'In shadow', body: "Famous AI exposure does not get a shortcut here, which Nvidia's demotion should make believable." } },
    }, 'shadow_only'), []);
});

test('a shadow page promises no alerts and heads its sections as an engine', () => {
    const c = JSON.parse(readFileSync(new URL('./content/NVDA.json', import.meta.url), 'utf8'));
    const html = renderPage(c, {
        mode: status.modeByTicker.NVDA,
        shadow: { snapshotAt: snapshot.snapshotAt, trade: snapshot.byTicker.NVDA },
    });
    assert.ok(!html.includes('Alerts arrive in Telegram'));
    assert.ok(!html.includes('fa-telegram'));
    assert.ok(html.includes('This engine sends no alerts.'));
    assert.ok(html.includes("There's no Telegram channel and no dashboard feed for it"));
    assert.ok(html.includes('fa-bell-slash'));
    for (const heading of ['How the NVDA engine runs in shadow', 'What the engine trades in shadow on',
        'Who a live NVDA engine would suit', 'What it would ask of you', 'NVDA in shadow, answered',
        'Latest shadow trade', 'Reading the shadow record.', 'data-notes-list']) {
        assert.ok(html.includes(heading), heading);
    }
    for (const gone of ['How the NVDA channel trades', 'Who the NVDA channel suits', 'Who a live NVDA channel would suit', 'Reading the ledger.']) {
        assert.ok(!html.includes(gone), gone);
    }
    // The trade rides in the page, once, for this symbol alone.
    assert.equal((html.match(/data-shadow-trade/g) || []).length, 1);
    const baked = JSON.parse(html.match(/data-shadow-trade>(.*?)<\/script>/s)[1]);
    assert.equal(baked.trade.symbol, 'NVDA');
    assert.equal(baked.snapshotAt, snapshot.snapshotAt);
    // A live page can't carry one, and a shadow page can't carry another
    // symbol's.
    assert.throws(() => renderPage(c, { mode: 'live', shadow: baked }), /live pages read the public ledger/);
    assert.throws(() => renderPage(c, {
        mode: 'demoted', shadow: { snapshotAt: snapshot.snapshotAt, trade: snapshot.byTicker.COIN },
    }), /belongs to COIN/);
    // Without a snapshot trade the page still builds, and the plaque takes
    // the quiet state at runtime.
    assert.ok(!renderPage(c, { mode: 'demoted' }).includes('data-shadow-trade'));
});

test('the plaque holds the trade and the notes hold the explanations', () => {
    // Shadow, real line: framing, quotes, line, plan, each said once.
    // The old stage-risk sentence repeated the framing and the quotes,
    // so it doesn't survive as a third row.
    const qqq = tradeNotes(model('QQQ'), 'real');
    assert.deepEqual(qqq.map((n) => n.label), ['In shadow', 'The quotes', 'The line', 'The plan']);
    assert.match(qqq[0].text, /isn't for sale and doesn't send alerts/);
    assert.match(qqq[0].text, /trade at the top of this page is the most recent one it closed, win or lose/);
    assert.match(qqq[1].text, /recorded quotes, not fills, and nobody traded this one/);
    assert.match(qqq[2].text, /The line is QQQ minute by minute.*Snapshot taken December 18th, 2026\./);
    assert.match(qqq[3].text, /not a claim that price reached them/);
    assert.equal(new Set(qqq.map((n) => n.text)).size, qqq.length);
    // The note describes the line that drew. Recorded points don't get
    // minute-by-minute language, and COIN's estimate gets its own row.
    const points = tradeNotes(model('QQQ'), 'points');
    assert.match(points[2].text, /joins the premiums quoted at entry and exit/);
    assert.ok(!/minute by minute/.test(points[2].text));
    assert.deepEqual(tradeNotes(model('COIN'), 'real').map((n) => n.label),
        ['In shadow', 'The estimate', 'The quotes', 'The line', 'The plan']);
    // Live never carries shadow language, and a trade with no plan gets
    // no plan note rather than a note about levels nobody showed.
    const live = tradeModel({
        stock: 'META', contract_type: 'Call', signal_title: 'Call Momentum', status: 'Closed',
        strike: 675, expiration: '2026-12-18', timestamp: '2026-12-16T15:20:00Z',
        closed_at: '2026-12-16T15:30:00Z', exit_reason: 'Initial Stop Hit',
        price: 676.61, exit_price: 672.78, entry_premium_real: 13.7, exit_premium: 11.4,
        entry_premium_source: 'midpoint', exit_premium_source: 'midpoint',
        entry_premium_origin: 'moomoo_live',
        play_stop: 672.9, play_tp1: 680.1, play_tp2: 683.2, play_tp3: 687.4,
    }, 'META');
    const liveNotes = tradeNotes(live, 'real');
    assert.deepEqual(liveNotes.map((n) => n.label), ['The trade', 'The line', 'The plan']);
    assert.match(liveNotes[0].text, /one trade, the latest to close, win or lose/);
    assert.ok(!/not fills|nobody traded|shadow/i.test(JSON.stringify(liveNotes)));
    assert.deepEqual(tradeNotes({ ...live, plan: null }, 'points').map((n) => n.label),
        ['The trade', 'The line']);
    assert.match(tradeNotes({ ...live, hasChart: false }, 'none')[1].text, /no honest line to draw/);
    // The renderer itself can't put a footnote back on the plaque. The
    // plan levels and one short shadow line stay, because one's a trade
    // fact and the other keeps shadow honest before any number appears.
    const js = readFileSync(new URL('../../assets/js/signal-latest-trade.mjs', import.meta.url), 'utf8');
    const plaque = js.slice(js.indexOf('function renderPlaque('), js.indexOf('/* Empty and unreachable'));
    assert.ok(plaque.includes('model.plan.text') && plaque.includes('Not for sale · No alerts'));
    for (const gone of ['model.framing', 'model.notes', 'model.plan.note', 'model.sourceLine',
        'model.noChartNote', 'NO_PREMIUM', 'sg-plaque-note', 'sg-plaque-framing', 'sg-plaque-source']) {
        assert.ok(!plaque.includes(gone), gone);
    }
});

/* The publisher conversion, on a fixture in Forge's exact shape. The
 * committed snapshot itself came through this path on December 18th,
 * 2026, and it matched the hand-carried version field for field, which
 * is the cross-check that let the hand version retire. */
test('the refresh converts Forge publisher shape and drops what pages should not carry', async () => {
    const { convertForgeSnapshot, buildSnapshot } = await import('./refresh-shadow-trades.mjs');
    const forge = {
        schema_version: 1,
        generated_at_et: '2026-12-18T22:58:57.008576-05:00',
        trades: {
            COIN: {
                symbol: 'COIN', shadow: true, status: 'closed',
                setup_title: 'Put Momentum', contract_type: 'put',
                strike: 98.5, expiry: '2026-12-18',
                entry_at_et: '2026-12-14T10:13:11-05:00',
                exit_at_et: '2026-12-17T10:03:03-05:00',
                underlying_at_entry: 97.04, underlying_at_exit: 92.07,
                premium_at_entry: 4.575, premium_at_exit: 7.475,
                premium_provenance: {
                    entry: { source: 'midpoint', kind: 'recorded' },
                    exit: { source: 'estimate_midpoint', kind: 'estimate' },
                },
                targets_at_entry: { tp1: 91.04, tp2: 86.24, tp3: 79.04 },
                initial_stop: 101.84, active_stop_at_exit: 91.04,
                exit_reason: 'Trailing Stop Hit',
                computed_pnl_per_contract: 290.0,
            },
            // No printable closed trade. Out of byTicker, quiet state.
            JPM: null,
        },
    };
    const out = convertForgeSnapshot(forge);
    assert.equal(out.snapshotAt, '2026-12-18');
    assert.equal(out.snapshotAtEt, forge.generated_at_et);
    assert.deepEqual(Object.keys(out.byTicker), ['COIN']);
    // Identical to what the committed snapshot carries for COIN.
    assert.deepEqual(out.byTicker.COIN, snapshot.byTicker.COIN);
    assert.equal(out.byTicker.COIN.exitPremiumKind, 'estimate_midpoint');
    assert.ok(!('active_stop_at_exit' in out.byTicker.COIN));
    assert.deepEqual(validateShadowTrade(out.byTicker.COIN, 'COIN'), []);
    // buildSnapshot routes on shape, and the page shape still works.
    assert.deepEqual(buildSnapshot(forge).byTicker, out.byTicker);
    assert.deepEqual(buildSnapshot(snapshot).byTicker, snapshot.byTicker);

    const clone = () => JSON.parse(JSON.stringify(forge));
    let bad = clone(); bad.schema_version = 2;
    assert.throws(() => convertForgeSnapshot(bad), /schema_version 2 isn't 1/);
    bad = clone(); bad.trades.COIN.rsi_at_entry = 61;
    assert.throws(() => convertForgeSnapshot(bad), /"rsi_at_entry" isn't in the publisher allowlist/);
    bad = clone(); bad.trades.COIN.premium_provenance.exit.vendor = 'x';
    assert.throws(() => convertForgeSnapshot(bad), /publisher allowlist/);
    bad = clone(); bad.trades.COIN.targets_at_entry.tp1_at = 'x';
    assert.throws(() => convertForgeSnapshot(bad), /publisher allowlist/);
    bad = clone(); bad.trades.COIN.premium_provenance.exit = { source: 'bs_model', kind: 'modeled' };
    assert.throws(() => convertForgeSnapshot(bad), /isn't printable.*emit null/s);
    bad = clone(); bad.trades.COIN.status = 'open';
    assert.throws(() => convertForgeSnapshot(bad), /isn't a closed shadow trade/);
    bad = clone(); delete bad.trades.COIN.initial_stop;
    assert.throws(() => convertForgeSnapshot(bad), /missing initial_stop/);
    // A recorded last traded price has a kind; it just isn't a midpoint.
    const last = clone();
    last.trades.COIN.premium_provenance.exit = { source: 'lastPrice', kind: 'recorded' };
    assert.equal(convertForgeSnapshot(last).byTicker.COIN.exitPremiumKind, 'recorded_last');
});
