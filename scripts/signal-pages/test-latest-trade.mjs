/* Latest closed trade card tests. The point of most of these is that
 * cherry-picking has no code path: newest closed trade wins, a loss
 * stays a loss, open trades don't exist as far as selection cares, and
 * estimated money never renders. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    selectLatestClosed, outcomeLabel, realMoney, cleanTitle, cardModel, loadLatest,
    tradeModel, chartGeometry, durationText, tradeNotes,
} from '../../assets/js/signal-latest-trade.mjs';

const row = (over = {}) => ({
    stock: 'META', contract_type: 'Call', signal_title: 'Call Pullback Signal',
    status: 'Closed', strike: 675, expiration: '2026-12-18',
    tp1_at: null, tp2_at: null, exit_reason: 'Initial Stop Hit',
    closed_at: '2026-12-16T15:30:33+00:00', timestamp: '2026-12-16T15:20:32+00:00',
    exit_premium: 11.4, entry_premium_real: 13.7,
    entry_premium_source: 'midpoint', exit_premium_source: 'midpoint',
    entry_premium_origin: 'moomoo_live', price: 676.61, exit_price: 672.78,
    ...over,
});
const olderWinner = () => row({
    exit_reason: 'TP3 Final Target', tp1_at: '2026-12-15T16:00:00Z', tp2_at: '2026-12-15T17:00:00Z',
    closed_at: '2026-12-15T18:00:00Z', timestamp: '2026-12-15T15:00:00Z', exit_premium: 24.5,
});

test('a losing latest trade stays, with a bigger older winner right beside it', () => {
    const rows = [olderWinner(), row(), olderWinner()];
    const picked = selectLatestClosed(rows, 'META');
    assert.equal(picked.exit_reason, 'Initial Stop Hit');
    const model = cardModel(picked, 'META');
    assert.equal(model.outcome, 'Stopped out');
    assert.equal(model.percent, '−16.8%');
    assert.equal(model.tone, 'down');
    // Order can't rescue a cherry-pick either.
    assert.equal(selectLatestClosed([...rows].reverse(), 'META').exit_reason, 'Initial Stop Hit');
});

test('open, unresolved, other-symbol, and undated rows never qualify', () => {
    const rows = [
        row({ status: 'Open', closed_at: '2026-12-18T19:00:00Z', exit_premium: 99 }),
        row({ exit_reason: null, closed_at: '2026-12-18T18:00:00Z' }),
        row({ exit_reason: '  ', closed_at: '2026-12-18T17:00:00Z' }),
        row({ stock: 'MSFT', closed_at: '2026-12-18T16:00:00Z' }),
        row({ closed_at: 'not a date' }),
        row(),
    ];
    assert.equal(selectLatestClosed(rows, 'META').closed_at, row().closed_at);
    assert.equal(selectLatestClosed(rows.slice(0, 5), 'META'), null);
    assert.equal(selectLatestClosed(null, 'META'), null);
});

test('the exit speaks, and a target stamp never becomes an outcome', () => {
    // Four of the first nine shadow trades registered a first-target hit on
    // a print that never reached the printed target, and live rows carry
    // the same kind of stamp. "Hit TP1" beside a trailing loss is exactly
    // the subtraction a skeptical reader does, so the stamps aren't read.
    assert.equal(outcomeLabel(row({ exit_reason: 'TP3 Final Target', tp1_at: 'x', tp2_at: 'x' })), 'Final target exit');
    assert.equal(outcomeLabel(row({ exit_reason: 'Trailing Stop Hit', tp1_at: 'x', tp2_at: 'x' })), 'Trailing stop');
    assert.equal(outcomeLabel(row({ exit_reason: 'Trailing Stop Hit', tp1_at: 'x' })), 'Trailing stop');
    assert.equal(outcomeLabel(row({ exit_reason: 'Continuation Stop' })), 'Stopped out');
    assert.equal(outcomeLabel(row({ exit_reason: 'Immediate Stop Exit' })), 'Stopped out');
    assert.equal(outcomeLabel(row({ exit_reason: 'Thursday Force Close', tp1_at: 'x' })), 'Force closed');
    assert.equal(outcomeLabel(row({ exit_reason: 'EOD Close' })), 'Force closed');
    assert.equal(outcomeLabel(row({ exit_reason: 'Something New Entirely' })), 'Closed');
});

test('money needs two real premiums; estimated legs omit it entirely', () => {
    assert.ok(realMoney(row()));
    assert.ok(realMoney(row({ entry_premium_source: 'lastPrice', exit_premium_source: 'lastPrice' })));
    for (const over of [
        { entry_premium_source: 'bs_model' },
        { exit_premium_source: 'bs_model' },
        { exit_premium_source: 'yahoo' },
        { entry_premium_source: null },
        { entry_premium_real: null },
        { entry_premium_real: 0 },
        { exit_premium: null },
    ]) {
        assert.equal(realMoney(row(over)), null, JSON.stringify(over));
        const model = cardModel(row(over), 'META');
        assert.equal(model.percent, null);
        assert.equal(model.premiums, null);
        assert.equal(model.outcome, 'Stopped out'); // the trade still shows, just without money
    }
});

test('the card reads in Eastern time with ordinal dates and clean copy', () => {
    const model = cardModel(row(), 'META');
    assert.equal(model.label, 'Latest closed trade · December 16th');
    assert.equal(model.contract, 'META $675 Call');
    assert.equal(model.detail, 'Call Pullback Signal · December 18th expiry');
    assert.equal(model.opened, 'December 16th, 10:20 AM ET');
    assert.equal(model.closed, 'December 16th, 10:30 AM ET');
    assert.equal(model.premiums, '$13.70 in, $11.40 out');
    // A close after midnight UTC still belongs to its Eastern evening.
    assert.equal(cardModel(row({ closed_at: '2026-12-17T01:30:00Z' }), 'META').closed,
        'December 16th, 8:30 PM ET');
    const msft = cardModel(row({
        stock: 'MSFT', contract_type: 'Put', signal_title: 'Put Momentum', strike: 422.5,
        entry_premium_real: 7.3, exit_premium: 5.825,
    }), 'MSFT');
    assert.equal(msft.contract, 'MSFT $422.50 Put');
    assert.equal(msft.percent, '−20.2%');
});

test('no source, origin, or vendor name can reach the model', () => {
    const model = cardModel(row({ entry_premium_origin: 'moomoo_live' }), 'META');
    assert.ok(!/moomoo|midpoint|lastPrice|yahoo/i.test(JSON.stringify(model)));
    assert.equal(cleanTitle('Call Momentum'), 'Call Momentum');
    assert.equal(cleanTitle('moomoo debug run'), null);
    assert.equal(cleanTitle('<b>Call</b>'), null);
    assert.equal(cleanTitle('x'.repeat(60)), null);
});

test('fallback covers a quiet channel, and empty is only ever an answered empty', async () => {
    const fleet = async () => [row({ stock: 'SPY' })];
    const found = await loadLatest('META', { snapshot: fleet, database: async () => [row()] });
    assert.equal(found.row.stock, 'META');
    // Snapshot down, database answers: still a trade.
    const rescued = await loadLatest('META', {
        snapshot: async () => { throw new Error('down'); }, database: async () => [row()],
    });
    assert.ok(rescued.row);
    // Database answered with nothing: that's the only empty.
    assert.deepEqual(await loadLatest('META', { snapshot: fleet, database: async () => [] }), { empty: true });
    // Nobody could answer (preview placeholders, say): an error, never a claim.
    assert.deepEqual(await loadLatest('META', {
        snapshot: fleet, database: async () => { throw new Error('no config'); },
    }), { error: true });
});

test('the model also carries the pieces, without touching the joined strings', () => {
    const model = cardModel(row(), 'META');
    assert.equal(model.symbol, 'META');
    assert.equal(model.strike, '$675');
    assert.equal(model.contractType, 'Call');
    assert.equal(model.setup, 'Call Pullback Signal');
    assert.equal(model.expiry, 'December 18th');
    assert.equal(model.entryPremium, '$13.70');
    assert.equal(model.exitPremium, '$11.40');
    assert.ok(Math.abs(model.percentValue - -16.788) < 0.01);
    assert.equal(model.openedDate, 'December 16th');
    assert.equal(model.openedTime, '10:20 AM ET');
    assert.equal(model.percent, '\u221216.8%');
    assert.equal(model.tone, 'down');
    assert.equal(model.outcome, 'Stopped out');
    assert.equal(model.closedDate, 'December 16th');
    assert.equal(model.closedTime, '10:30 AM ET');
    // The plaque reads this same gate, so no layout can show money
    // the ledger didn't record.
    const bare = cardModel(row({ entry_premium_source: 'bs_model' }), 'META');
    for (const key of ['entryPremium', 'exitPremium', 'percentValue', 'percent', 'premiums']) {
        assert.equal(bare[key], null, key);
    }
    assert.equal(bare.outcome, 'Stopped out');
});

test('the plaque tells a ten-minute stop-out straight, two recorded points and all', () => {
    const model = tradeModel(row(), 'META');
    assert.equal(model.contract, '$675 Call');
    assert.equal(model.duration, '10 min');
    assert.ok(model.hasChart);
    assert.deepEqual(model.points.map((p) => [p.short, p.premium]), [['Entry', '$13.70'], ['Exit', '$11.40']]);
    assert.deepEqual(model.events.map((e) => e.name), ['Signal sent', 'Initial stop hit']);
    assert.deepEqual(model.events.map((e) => e.underlying), ['$676.61', '$672.78']);
    assert.deepEqual(model.events.map((e) => e.when), ['10:20 AM ET', '10:30 AM ET']);
    // The plaque carries the result itself. There's no device around it
    // and no second card underneath to hold the percentage.
    assert.equal(model.closedDate, 'December 16th');
    // The loss slopes down on the chart. It doesn't get hidden or softened.
    const g = chartGeometry(model.points);
    assert.equal(g.segments.length, 1);
    assert.equal(g.segments[0].tone, 'down');
    assert.ok(g.coords[1].y > g.coords[0].y);
    assert.equal(g.baselineY, g.coords[0].y);
});

const runner = (over = {}) => row({
    signal_title: 'Call Momentum', exit_reason: 'TP3 Final Target',
    timestamp: '2026-12-15T14:40:00Z', tp1_at: '2026-12-15T15:40:00Z',
    tp2_at: '2026-12-15T16:40:00Z', closed_at: '2026-12-17T17:20:00Z',
    price: 470.10, tp1_price: 474.25, tp2_price: 478.50, exit_price: 483.10,
    entry_premium_real: 8, tp1_premium: 9.5, tp2_premium: 11,
    tp3_premium: 12.5, exit_premium: 12.5,
    play_stop: 466.90, play_tp1: 474.10, play_tp2: 476.50, play_tp3: 480.10,
    tp1_premium_source: 'midpoint', tp2_premium_source: 'lastPrice',
    tp3_premium_source: 'midpoint', ...over,
});

test('targets show as the plan at entry, never as hits, on a live trade too', () => {
    const model = tradeModel(runner(), 'META');
    // The row carries TP1 and TP2 stamps, touch prices, and target
    // premiums. None of them becomes an event, a point, or a word on the
    // plaque, because the stamps can't always support the claim they'd make.
    assert.deepEqual(model.points.map((p) => p.short), ['Entry', 'Final']);
    assert.deepEqual(model.events.map((e) => e.name), ['Signal sent', 'Final target exit']);
    assert.equal(model.events.at(-1).when, 'December 17th · 12:20 PM ET');
    assert.equal(model.duration, '2d 2h');
    assert.ok(!/TP1|TP2|reached.*target.*reached|✓|✔/.test(JSON.stringify(
        { events: model.events, outcome: model.outcome, points: model.points.map((p) => p.short) })));
    // The plan is the play snapshot from signal time, not the touch prices
    // sitting right beside it in the same row.
    assert.equal(model.plan.text, 'Plan at entry: stop $466.90, targets $474.10, $476.50 and $480.10.');
    assert.match(model.plan.note, /not a claim that price reached them/);
    // A row from before the play payload existed gets no plan, never a
    // partial one and never one rebuilt from touch prices.
    assert.equal(tradeModel(runner({ play_tp3: null }), 'META').plan, null);
    assert.equal(tradeModel(row(), 'META').plan, null);
    const g = chartGeometry(model.points);
    assert.equal(g.segments.length, 1);
    assert.equal(g.segments[0].tone, 'up');
});

test('modeled or missing premiums never become points, and no ends means no chart', () => {
    const modeled = tradeModel(runner({ tp1_premium_source: 'bs_model', tp2_premium: null }), 'META');
    assert.deepEqual(modeled.points.map((p) => p.short), ['Entry', 'Final']);
    assert.equal(modeled.events.length, 2);
    // A chart with no exit would pretend the trade ended at entry.
    const noExit = tradeModel(runner({ exit_premium: null, tp3_premium: null }), 'META');
    assert.equal(noExit.hasChart, false);
    assert.deepEqual(noExit.points, []);
    assert.equal(noExit.events.length, 2);
    assert.equal(noExit.percent, null); // no recorded ends, no percentage either
    for (const over of [
        { entry_premium_origin: 'yahoo' },
        { entry_premium_origin: null },
        { timestamp: '2026-11-20T15:20:00Z', closed_at: '2026-11-20T15:30:00Z' },
    ]) {
        assert.equal(realMoney(row(over)), null, JSON.stringify(over));
        assert.equal(tradeModel(row(over), 'META').hasChart, false, JSON.stringify(over));
    }
});

test('no recorded premiums still gets the real line, never a silent blank', () => {
    // SPY, December 24th, 2026: entry premium unrecorded, exit modeled.
    // The old gate blanked the whole engraving even though the minute
    // bars were sitting there. CRM and AMZN were blank the same way.
    const spy = tradeModel(row({
        stock: 'SPY', strike: 737, exit_reason: 'Trailing Stop Hit',
        entry_premium_real: null, exit_premium: 3, exit_premium_source: 'bs_model',
        price: 736.9, exit_price: 739.4,
    }), 'SPY');
    assert.equal(spy.hasChart, false); // no premium points, no percentage
    assert.equal(spy.percent, null);
    assert.deepEqual(spy.points, []);
    // But the real line's markers exist, carrying the underlying the
    // ledger saw, never a modeled premium dressed as recorded.
    assert.deepEqual(spy.marks.map((m) => [m.short, m.premium, m.underlying]),
        [['Entry', null, '$736.90'], ['Exit', null, '$739.40']]);
    const w = barWindow(session('2026-12-16', 30, 390),
        Date.parse('2026-12-16T15:20:32Z'), Date.parse('2026-12-16T15:30:33Z'));
    const g = realLineGeometry(w, spy);
    assert.equal(g.points.length, 2);
    assert.ok(g.points.every((pt) => pt.premium == null && pt.underlying));
    // Notes describe the line that drew; the no-line note only when
    // neither source could draw.
    const real = tradeNotes(spy, 'real');
    assert.match(real.find((n) => n.label === 'The line').text, /minute by minute/);
    assert.match(real.find((n) => n.label === 'The line').text, /no honest percentage/);
    assert.ok(!real.some((n) => n.label === 'No line'));
    assert.ok(tradeNotes(spy, 'none').some((n) => n.label === 'No line'));
    // One recorded leg (AMZN's shape) keeps its premium marker; the
    // modeled leg carries the underlying instead.
    const oneLeg = tradeModel(row({ exit_premium_source: 'bs_model' }), 'META');
    assert.equal(oneLeg.hasChart, false);
    assert.deepEqual(oneLeg.marks.map((m) => m.premium), ['$13.70', null]);
});

test('the scale stays honest: a small loss cannot borrow a big one\'s drama', () => {
    const drop = (exit) => {
        const g = chartGeometry(tradeModel(row({ exit_premium: exit }), 'META').points);
        return g.coords[1].y - g.coords[0].y;
    };
    assert.ok(drop(13.2) < drop(11.4) / 2);
    assert.equal(durationText('2026-12-16T15:30:00Z', '2026-12-16T16:40:00Z'), '70 min');
    assert.equal(durationText('2026-12-16T15:30:00Z', '2026-12-16T18:00:00Z'), '2h 30m');
});

test('the phone is gone for good, and no scene puts type on its object', async () => {
    const { readFile } = await import('node:fs/promises');
    const [js, css, gen] = await Promise.all([
        readFile(new URL('../../assets/js/signal-latest-trade.mjs', import.meta.url), 'utf8'),
        readFile(new URL('../../assets/css/signal-page.css', import.meta.url), 'utf8'),
        readFile(new URL('./generate.mjs', import.meta.url), 'utf8'),
    ]);
    // Three rounds died on a device with live type pasted on it. The
    // hardware, the fake interface, the ticket, and the measured overlay
    // all stay gone, along with every parameter that picked between them.
    for (const dead of [/sg-phone/, /sg-screen/, /sg-msg/, /data-phone/, /\?phone=/,
        /phoneScene/, /screenModel/, /renderScreen/, /STATUS_ICONS/, /liquid-glass/,
        /\?card=/, /cardVariant/, /sg-peek/, /sg-ticket/, /renderTicket/,
        /SCENE_SCREENS/, /--screen-left/, /glass-phone/, /dynamic island/i]) {
        assert.ok(!dead.test(js + css + gen), String(dead));
    }
    // One plaque, one scene, one data layer.
    assert.ok(js.includes('renderPlaque(plaque, model)'));
    assert.ok(js.includes("stage.querySelector('[data-plaque]')"));
    assert.ok(css.includes('.sg-plaque-rule') && css.includes('.sg-light-core'));
    assert.ok(css.includes('.sg-thread') && js.includes('eventThread(model)'),
        'the moments ride the thread of light, not a table');
    // The prototype rounds stay deleted across all three files: no
    // picker, no ?hero= parameter, no lighthouse, card scene, titanium
    // cuts, plate, or moving light, and no second chart for a scene that
    // no longer exists. The membership card art itself stays on disk for
    // pricing, which is a file decision rather than page code.
    for (const dead of [/sg-hero-picker/, /data-hero-pick/, /\?hero=/, /data-hero=/,
        /sg-variant/, /sg-v-lighthouse/, /sg-v-card/, /sg-v-t[123]/, /sg-v-e[123]/,
        /sg-titanium/, /sg-plate-/, /sg-word-light/, /sg-card-grid/,
        /lighthouse\.webp/, /membership-card\.webp/, /LIGHT_SCENES/,
        /premiumChart/, /sg-chart-/, /sg-events/, /sg-engraved-light/,
        /TEMPORARY/]) {
        assert.ok(!dead.test(js + css + gen), String(dead));
    }
    // One geometry for the one hero, and the honest scale inside it never
    // bends, so the line can't borrow drama the trade didn't have.
    assert.ok(js.includes('const LIGHT_SCENE = { width: 1000'));
    assert.ok(js.includes('chartGeometry(model.points, scene)'));
    // The stage carries no light box at all. Pools behind the letters
    // read as a random hue against the black, so they came out entirely;
    // the line's own glow is the only light in the scene.
    assert.ok(!/\.sg-stage::before/.test(css), 'no pool layer behind the engraving');
    assert.ok(!/\.sg-engraving::before/.test(css), 'the letters carry no light box of their own');
    assert.ok(!css.includes('radial-gradient'), 'no background wash anywhere');
    // The engraving earns its place without a picture, so its CSS can't
    // reach for one either.
    const hero = css.slice(css.indexOf('the engraving and its plaque'));
    assert.ok(!/\.(webp|png|jpe?g|avif)/i.test(hero.slice(0, hero.indexOf('shared section language'))),
        'the engraving uses no image file, only inline grain');
    assert.ok(css.includes('prefers-reduced-motion: reduce'));
});

/* The real line: bars decide the shape, gaps break the path, and the
 * recorded-points line stays the only fallback. */
import { barDates, barWindow, realLineGeometry, linePath, fetchBars } from '../../assets/js/signal-latest-trade.mjs';

const minute = (iso, close) => [Date.parse(iso), close, close + 1, close - 1, close, 100];
const session = (day, from, count, start = 100) => Array.from({ length: count }, (_, i) =>
    minute(`${day}T${String(14 + Math.floor((from + i) / 60)).padStart(2, '0')}:${String((from + i) % 60).padStart(2, '0')}:00Z`, start + i * 0.1));

test('the window keeps the trade plus scaled context, and drops malformed bars', () => {
    const opened = Date.parse('2026-12-16T15:20:32Z'), closed = Date.parse('2026-12-16T15:30:33Z');
    const raw = [...session('2026-12-16', 30, 390), ['junk'], [1, 2, 3], minute('2026-12-16T15:25:00Z', -5)];
    const w = barWindow(raw, opened, closed);
    assert.equal(w.tradeTo - w.tradeFrom + 1, 11);
    assert.equal(w.tradeFrom, 12);
    assert.equal(w.bars.length - 1 - w.tradeTo, 12);
    assert.equal(barWindow([], opened, closed), null);
    assert.equal(barWindow(session('2026-12-15', 30, 390), opened, closed), null);
});

test('an overnight gap breaks the path and takes visible width', () => {
    const opened = Date.parse('2026-12-15T19:50:00Z'), closed = Date.parse('2026-12-16T15:00:00Z');
    const raw = [...session('2026-12-15', 30, 390, 100), ...session('2026-12-16', 30, 390, 90)];
    const w = barWindow(raw, opened, closed);
    const model = { points: [
        { short: 'Entry', premium: '$2.00', atMs: opened, underlyingValue: 101 },
        { short: 'Exit', premium: '$1.00', atMs: closed, underlyingValue: 92 }] };
    const g = realLineGeometry(w, model);
    const d = linePath(g.coords, g.tradeFrom, g.tradeTo);
    assert.equal((d.match(/M/g) || []).length, 2, 'one break, at the closed market');
    const i = g.coords.findIndex((c, j) => j > 0 && c.time - g.coords[j - 1].time > 3600000);
    assert.ok(g.coords[i].x - g.coords[i - 1].x > (g.coords[2].x - g.coords[1].x) * 4, 'the break is wider than a minute');
    assert.ok(g.points[0].x < g.points[1].x);
    assert.ok(barDates(opened, closed).includes('2026-12-15'));
    assert.ok(barDates(opened, closed).includes('2026-12-16'));
    assert.deepEqual(barDates(opened, opened + 20 * 86400000), []);
    // A trade that closed today doesn't ask the bars route for next week.
    const today = Date.parse('2026-12-18T23:00:00-05:00');
    assert.ok(barDates(today - 3600000, today - 1800000, today).every((d) => d <= '2026-12-18'));
});

test('no bars means no invented line, and a wrong session never counts', async () => {
    const opened = Date.parse('2026-12-16T15:20:32Z'), closed = Date.parse('2026-12-16T15:30:33Z');
    assert.equal(await fetchBars('META', opened, closed, { fetchFn: async () => { throw new Error('down'); } }), null);
    const wrong = async () => ({ ok: true, json: async () => ({ symbol: 'META', date: '2026-12-01', bars: session('2026-12-16', 30, 390) }) });
    assert.equal(await fetchBars('META', opened, closed, { fetchFn: wrong }), null);
    const { readFileSync } = await import('node:fs');
    const js = readFileSync(new URL('../../assets/js/signal-latest-trade.mjs', import.meta.url), 'utf8');
    assert.ok(js.includes("stage.querySelector('[data-light-scene]')?.append(lightLine(model))"), 'recorded-points fallback stays');
    assert.ok(!js.includes('if (!model.hasChart) { stage.classList.add'), 'bars are tried before the premium gate');
    assert.ok(js.includes('sg-engraving-noline'), 'neither source means a said-so stage, not a silent blank');
    assert.ok(!/yahoo|barchart|moomoo/i.test(js.split('source.textContent')[1]?.slice(0, 300) || ''), 'small print names no vendor');
});

test('markers sit exactly on the line at their minute', () => {
    // The bug he caught: a dot at the ledger's mid-minute price, slid
    // halfway to the next bar by its seconds, floated a dollar off a
    // line made of minute closes. Every marker now shares coordinates
    // with the bar point of the minute it happened in.
    const opened = Date.parse('2026-12-16T15:20:32Z'), closed = Date.parse('2026-12-16T15:30:33Z');
    const raw = session('2026-12-16', 30, 390);
    const w = barWindow(raw, opened, closed);
    const model = { points: [
        { short: 'Entry', premium: '$13.70', atMs: opened, underlyingValue: 676.61 },
        { short: 'Mid', premium: '$15.00', atMs: Date.parse('2026-12-16T15:25:47Z'), underlyingValue: 999 },
        { short: 'Exit', premium: '$11.40', atMs: closed, underlyingValue: 672.78 }] };
    const g = realLineGeometry(w, model);
    for (const p of g.points) {
        const c = g.coords.find((b) => b.time === p.barTime);
        assert.ok(c, 'marker names a real bar');
        assert.equal(p.x, c.x); assert.equal(p.y, c.y);
        assert.ok(p.atMs >= c.time && p.atMs < c.time + 60000, 'the minute it happened in');
    }
    // Recorded figures ride along untouched; only the dot moved.
    assert.equal(g.points[0].underlyingValue, 676.61);
    assert.equal(g.points[0].premium, '$13.70');
    // A timestamp in the overnight gap takes the nearest traded minute,
    // still exactly on the line.
    const night = barWindow([...session('2026-12-15', 30, 390, 100), ...session('2026-12-16', 30, 390, 90)],
        Date.parse('2026-12-15T19:50:00Z'), Date.parse('2026-12-16T15:00:00Z'));
    const ng = realLineGeometry(night, { points: [{ short: 'Exit', atMs: Date.parse('2026-12-15T21:00:30Z'), underlyingValue: 95 }] });
    const c = ng.coords.find((b) => b.time === ng.points[0].barTime);
    assert.equal(ng.points[0].x, c.x); assert.equal(ng.points[0].y, c.y);
});

test('the live shadow route converts through the same gates, or not at all', async () => {
    const { shadowTradeFromPublisher } = await import('../../assets/js/signal-latest-trade.mjs');
    const trade = {
        symbol: 'QQQ', shadow: true, status: 'closed', setup_title: 'Put Momentum',
        contract_type: 'put', strike: 635, expiry: '2026-12-18',
        entry_at_et: '2026-12-15T12:20:32-05:00', exit_at_et: '2026-12-16T13:50:15-05:00',
        underlying_at_entry: 630, underlying_at_exit: 632,
        premium_at_entry: 9.55, premium_at_exit: 7.13,
        premium_provenance: { entry: { source: 'midpoint', kind: 'recorded' },
            exit: { source: 'estimate_midpoint', kind: 'estimate' } },
        targets_at_entry: { tp1: 627, tp2: 624.6, tp3: 621 }, initial_stop: 632.4,
        active_stop_at_exit: 630, exit_reason: 'Trailing Stop Hit',
        computed_pnl_per_contract: -242,
    };
    const payload = (t) => ({ schema_version: 1, generated_at_et: '2026-12-18T23:41:39-05:00', trades: { QQQ: t } });
    const ok = shadowTradeFromPublisher(payload(trade), 'QQQ');
    assert.ok(ok && ok.model.mode === 'shadow' && ok.model.notes[0].includes('estimate'));
    assert.ok(!('active_stop_at_exit' in ok.trade));
    // Every unusable shape returns null, so the baked snapshot stands.
    assert.equal(shadowTradeFromPublisher(payload({ ...trade, shadow: false }), 'QQQ'), null);
    assert.equal(shadowTradeFromPublisher(payload({ ...trade, status: 'open' }), 'QQQ'), null);
    assert.equal(shadowTradeFromPublisher(payload({ ...trade, premium_provenance: { entry: { source: 'model', kind: 'modeled' }, exit: trade.premium_provenance.exit } }), 'QQQ'), null);
    assert.equal(shadowTradeFromPublisher(payload({ ...trade, computed_pnl_per_contract: 999 }), 'QQQ'), null);
    assert.equal(shadowTradeFromPublisher(payload({ ...trade, targets_at_entry: { tp1: 640, tp2: 645, tp3: 650 } }), 'QQQ'), null);
    assert.equal(shadowTradeFromPublisher({ schema_version: 2, trades: {} }, 'QQQ'), null);
    assert.equal(shadowTradeFromPublisher(null, 'QQQ'), null);
});
