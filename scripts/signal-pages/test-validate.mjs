#!/usr/bin/env node
/* test-validate.mjs: every failure class in the signal page content
 * contract actually fails, and an honest pair of pages passes.
 *
 * Fixtures are synthetic on purpose. Invented tickers and invented
 * companies keep real symbol copy out of the test file, so nobody can
 * mistake a fixture sentence for approved page copy.
 *
 *   node --test scripts/signal-pages/test-validate.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, validateAll, validateStatus } from './validate.mjs';

// Two word banks, so the "valid pair" shares almost no vocabulary and the
// duplicate tests control exactly what gets copied.
const BANKS = {
    ZZZA: {
        name: 'Zephyr Kites', thing: 'kites', season: 'spring winds',
        event: 'harbor festival orders', habit: 'gusts arrive in long bands',
        setup: 'Coastal drift', other: 'ZZZB',
    },
    ZZZB: {
        name: 'Quarry Anvils', thing: 'anvils', season: 'winter forge runs',
        event: 'railway contract bids', habit: 'weight settles in heavy steps',
        setup: 'Forge floor', other: 'ZZZA',
    },
};

function fixture(ticker) {
    const b = BANKS[ticker];
    const c = {
        ticker,
        slug: `${ticker.toLowerCase()}-signal`,
        name: b.name,
        about: { type: 'Corporation', name: `${b.name} Inc.`, tickerSymbol: `NASDAQ:${ticker}`, url: `https://${ticker.toLowerCase()}.test` },
        logo: { src: `assets/logos/${ticker}.svg` },
        accent: '#3366aa',
        glow: 'rgba(51,102,170,0.12)',
        seo: {
            description: `${ticker} options signals from Blue Chip Signals. The setups traded on ${b.thing}, the contract used, and who should skip this channel.`,
            schemaDescription: `Options signals for ${b.name}, with setups and risk in plain terms.`,
        },
        hero: {
            badgeLabel: b.name,
            line: `${b.thing[0].toUpperCase() + b.thing.slice(1)} move when ${b.season} build, not on quiet mornings.`,
            description: `This channel watches ${b.name} through the session and waits for ${b.habit}. Alerts name the contract and the plan before anything opens, so you judge the trade instead of chasing a headline.`,
            source: { label: 'Company site', url: `https://${ticker.toLowerCase()}.test/investors` },
        },
        contract: {
            holding: 'overnight',
            shape: 'Weekly contract expiring this Friday',
            entryDays: 'Entries open Monday through Wednesday',
            moneyness: 'The contract sits in the money at entry',
            forceClose: 'Positions close Thursday afternoon, whatever the tape says',
        },
        drivers: [
            { title: `${b.season} set the tempo`, body: `Demand for ${b.thing} bunches into ${b.season}, so the stock spends long stretches doing very little and then covers ground quickly once buyers show up together.` },
            { title: 'Orders land in clumps', body: `${b.event[0].toUpperCase() + b.event.slice(1)} arrive as single large announcements rather than a steady stream, which makes overnight gaps part of the normal character here.` },
            { title: 'Thin afternoons punish chasing', body: `Once the morning crowd leaves, ${b.habit} and late entries pay for excitement that already happened. Patience costs less than urgency on this name.` },
        ],
        setupsIntro: `One setup carries this channel, because ${b.thing} reward a narrow kind of patience.`,
        setups: [{
            name: b.setup,
            body: `The engine waits for ${b.habit} after a stretch of quiet trading, then looks for buyers defending the first pullback instead of abandoning it. The point is joining a move that already proved it has sponsorship. Guessing the turn early is how this name takes money from impatient traders.`,
            contract: 'Weekly Friday expiry, in the money at entry',
            risk: 'A stop ships with the alert, and the position closes Thursday regardless',
        }],
        nonSetups: `There is no separate earnings setup on ${b.name}. Report weeks run through the same setup with the same rules, and the channel simply sits out when nothing qualifies.`,
        fit: {
            attention: `Expect quiet stretches broken by fast days around ${b.season}. You need to check alerts during the session, but you won't babysit positions minute by minute.`,
            skip: `Skip this channel if slow weeks bore you into forcing trades elsewhere. ${b.thing[0].toUpperCase() + b.thing.slice(1)} pay the traders who can wait.`,
        },
        faq: [
            { q: `Why does the ${ticker} channel go quiet for weeks?`, a: `Because ${b.season} drive most of the real movement. Outside those windows the setup rarely qualifies, and the channel would rather send nothing than manufacture activity to look busy.`, symbolSpecific: true },
            { q: `What happens around ${b.event}?`, a: `The same setup applies, with no special event rules. Large announcements often gap the stock overnight, so position size deserves extra respect in those weeks.`, symbolSpecific: true },
            { q: 'How do alerts arrive?', a: 'Alerts land in the private Telegram channel and the member dashboard at the same time. Each one names the contract, the entry plan, the stop, and the targets.', symbolSpecific: false },
        ],
        related: [
            { kind: 'ticker', ref: b.other, reason: `A heavier, slower name if ${b.thing} move too fast for your taste.` },
            { kind: 'guide', ref: 'pages/guides/meta-earnings-trading.html', label: 'Earnings trading guide', reason: `How event weeks change sizing, useful before ${b.season} arrive.` },
        ],
        close: { punchline: 'Kites pay the patient and charge everyone who chases a gust.' },
    };
    if (ticker === 'ZZZB') {
        // Genuinely different prose, not a noun swap. The validator would
        // rightly reject a fixture built the lazy way.
        c.seo = {
            description: 'Blue Chip Signals trades Quarry Anvils only when forge demand shows up in the tape. Contract, setup, and risk, explained plainly.',
            schemaDescription: 'Quarry Anvils signal channel: setup, contract, and risk.',
        };
        c.hero.line = 'Heavy names telegraph their moves through volume, and this one is no exception.';
        c.hero.description = 'Railway buyers and forge operators drive Quarry Anvils in long cycles. The channel ignores daily noise, waits for sponsorship to appear, then sends a complete plan with entry, stop, and targets attached.';
        c.drivers = [
            { title: 'Cycle first, chart second', body: 'Industrial spending decides whether this stock trends or grinds sideways for months. Reading the cycle correctly matters far more than any single afternoon of price action.' },
            { title: 'Big bids, long silences', body: 'Contract announcements arrive a few times a year and repricing happens in one overnight jump. Between those dates, liquidity thins and ranges compress hard.' },
            { title: 'Momentum arrives late', body: 'Institutions need weeks to build positions in a name this heavy, so real trends here tend to persist once they finally get underway properly.' },
        ];
        c.setupsIntro = 'A single, slow setup fits a stock that rewards preparation over reflexes.';
        c.setups[0].body = 'After months of compression, the engine watches for volume expanding as price leaves its base, then requires the first retest to hold above that base. Entries come on strength that institutions have already paid for. Bottom fishing a heavy industrial name usually means catching weight, not value.';
        c.nonSetups = 'Nothing here chases headlines or tries to catch falling prices. If the base never breaks with sponsorship behind it, the channel stays silent and capital stays home.';
        c.fit = {
            attention: 'This channel suits someone who checks in daily rather than hourly. Positions develop over days, alerts are rare, and boredom is the main occupational hazard.',
            skip: 'Active traders who want weekly action should look elsewhere. Quarry Anvils can sit motionless through an entire quarter without offering anything honest.',
        };
        c.faq[0] = { q: 'How often does Quarry Anvils actually move?', a: 'Real trends show up a few times a year, usually when industrial spending turns. The rest of the calendar is compression, and the channel treats compression as a reason to wait.', symbolSpecific: true };
        c.faq[1] = { q: 'Do contract bids change the rules?', a: 'They change the stakes, not the rules. A bid can gap the stock before anyone can react, so the stop and the position size carry more weight than the entry itself.', symbolSpecific: true };
        c.related[0].reason = 'A light, seasonal name for contrast with this heavy cycle.';
        c.related[1].reason = 'Sizing around scheduled events, relevant when bids land.';
        c.close.punchline = 'Heavy names move rarely, so preparation does the work here.';
    }
    return c;
}

const OPTS = { knownTickers: ['ZZZA', 'ZZZB'], fileExists: () => true };
const clone = (c) => JSON.parse(JSON.stringify(c));
const has = (errors, s) => errors.some((e) => e.toLowerCase().includes(s.toLowerCase()));

test('an honest pair of distinct pages passes', () => {
    assert.deepEqual(validateAll([fixture('ZZZA'), fixture('ZZZB')], OPTS), []);
});

test('missing and thin required fields fail', () => {
    const c = fixture('ZZZA');
    delete c.nonSetups;
    c.hero.description = 'Too short.';
    const e = validate(c, OPTS);
    assert.ok(has(e, 'nonSetups is required'));
    assert.ok(has(e, 'hero.description is required'));
});

test('unknown fields fail, so status and record cannot sneak into content', () => {
    const c = fixture('ZZZA');
    c.status = 'live';
    c.record = { n: 86 };
    assert.ok(has(validate(c, OPTS), 'unknown field "status"'));
    assert.ok(has(validate(c, OPTS), 'unknown field "record"'));
});

test('placeholder text fails in its usual shapes', () => {
    for (const fill of ['TBD', 'Lorem ipsum dolor sit amet, this is filler copy here.', '[driver body here]', '{{ticker}} moves a lot in the spring season every year.']) {
        const c = fixture('ZZZA');
        c.drivers[0].body = fill.padEnd(90, ' more words to clear the length check.');
        assert.ok(has(validate(c, OPTS), 'placeholder'), fill);
    }
});

test('a ticker-swap copy of another page fails the duplicate check', () => {
    const a = fixture('ZZZA');
    const b = clone(a);
    b.ticker = 'ZZZB'; b.slug = 'zzzb-signal'; b.name = 'Quarry Anvils';
    b.about = { ...b.about, name: 'Quarry Anvils Inc.', tickerSymbol: 'NASDAQ:ZZZB' };
    b.logo.src = 'assets/logos/ZZZB.svg';
    b.related[0].ref = 'ZZZA';
    // Swap the visible identity words, the way the old scaffold did.
    const swap = (v) => typeof v === 'string'
        ? v.replaceAll('ZZZA', 'ZZZB').replaceAll('Zephyr Kites', 'Quarry Anvils').replaceAll('kites', 'anvils')
        : Array.isArray(v) ? v.map(swap) : v && typeof v === 'object'
            ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v;
    const e = validateAll([a, swap(b)], OPTS);
    assert.ok(has(e, 'copies'), e.join('\n'));
});

test('one borrowed sentence fails even when the rest is original', () => {
    const a = fixture('ZZZA');
    const b = fixture('ZZZB');
    b.fit.skip = a.fit.skip.replaceAll('Kites', 'Anvils');
    assert.ok(has(validateAll([a, b], OPTS), 'copies'));
});

test('engine secrets, vendors, and ungrounded claims fail', () => {
    for (const bad of ['MFI above the line confirms it.', 'Quotes come from Moomoo in real time.', 'Weekly signals every single week, count on it.', 'The scan runs every 10 minutes all session.']) {
        const c = fixture('ZZZA');
        c.setups[0].body += ` ${bad}`;
        assert.ok(has(validate(c, OPTS), 'forbidden term'), bad);
    }
});

test('bot, guarantees, fake proof, verdicts, and em dashes fail', () => {
    for (const bad of ['Our bot watches the tape.', 'Guaranteed returns for patient members.', 'Risk-free entries, every time.', 'Members love this channel.', 'The internal verdict stays strong.', 'Quiet weeks — then fast days.']) {
        const c = fixture('ZZZA');
        c.hero.description += ` ${bad}`;
        assert.ok(has(validate(c, OPTS), 'copy rule'), bad);
    }
});

test('hand-typed record and sizing numbers fail', () => {
    for (const bad of ['The win rate sits near half.', '42.3 percent of resolved live trades hit TP1.', 'That is 30 of 71 trades so far.', 'The last 20 trades hold seven wins.', 'Contracts run $634 average per trade.']) {
        const c = fixture('ZZZA');
        c.faq[0].a += ` ${bad}`;
        assert.ok(has(validate(c, OPTS), 'hand-types'), bad);
    }
});

test('driver and FAQ counts hold their limits', () => {
    const c = fixture('ZZZA');
    c.drivers = c.drivers.slice(0, 2);
    assert.ok(has(validate(c, OPTS), '3 to 5'));
    const d = fixture('ZZZA');
    d.faq = d.faq.map((f) => ({ ...f, symbolSpecific: false }));
    assert.ok(has(validate(d, OPTS), 'symbol-specific'));
    const e = fixture('ZZZA');
    e.faq.push({ q: 'One question too many for this page?', a: 'This answer exists only to push the FAQ past four entries, which the contract forbids.', symbolSpecific: true },
        { q: 'And another question beyond the limit?', a: 'A fifth entry means the page is padding instead of answering what prospects actually ask.', symbolSpecific: true });
    assert.ok(has(validate(e, OPTS), '2 to 4'));
});

test('related links must resolve and never point home', () => {
    const c = fixture('ZZZA');
    c.related[0].ref = 'ZZZA';
    assert.ok(has(validate(c, OPTS), 'itself'));
    const d = fixture('ZZZA');
    assert.ok(has(validate(d, { ...OPTS, fileExists: (p) => !p.includes('guides') }), 'does not exist'));
    const e = fixture('ZZZA');
    e.related[0].ref = 'NOPE';
    assert.ok(has(validate(e, OPTS), 'not a known channel'));
});

test('a shadow channel cannot read as live or purchasable', () => {
    const c = fixture('ZZZA');
    c.hero.line = 'A live channel you can buy today for spring moves.';
    const e = validateStatus(c, 'demoted');
    assert.ok(has(e, 'modules.shadow is required'));
    assert.ok(has(e, 'live or purchasable'));
});

test('the honest shadow sentence passes, and live pages drop the module', () => {
    const c = fixture('ZZZA');
    c.modules = { shadow: { title: 'In shadow, on purpose', body: 'This is not a live channel you can buy. The engine keeps trading it in shadow with real recorded premiums, and it earns its way back only when its own record says so. No date is promised.' } };
    c.faq[2] = { q: 'Can I get these alerts?', a: 'Not right now. The channel sits in shadow, so nothing fires to members. The page stays up because the honest story matters more than pretending the channel does not exist.', symbolSpecific: true };
    assert.deepEqual(validateStatus(c, 'demoted'), []);
    assert.ok(has(validateStatus(c, 'live'), 'still carries a shadow module'));
    assert.ok(has(validateStatus(c, undefined), 'refusing to guess'));
});

test('SPCX is SpaceX, never an ETF', () => {
    const c = fixture('ZZZA');
    c.ticker = 'SPCX'; c.slug = 'spcx-signal'; c.name = 'SPDR Portfolio Fund';
    c.about = { type: 'InvestmentFund', name: 'SPDR Portfolio', tickerSymbol: 'NYSE:SPCX', url: 'https://spcx.test' };
    c.hero.description += ' This S&P 500 ETF tracks the broad market.';
    const e = validate(c, { knownTickers: ['SPCX', 'ZZZB'], fileExists: () => true });
    assert.ok(has(e, 'must say SpaceX'));
    assert.ok(has(e, 'describes SPCX as an ETF'));
});

test('0DTE module only fits a same-day channel', () => {
    const c = fixture('ZZZA');
    c.modules = { zeroDte: { title: 'Same-day expiry', body: 'This module explains same-day contracts at length, but the channel holds overnight, so the validator should refuse the pairing outright.' } };
    assert.ok(has(validate(c, OPTS), 'same-day channel'));
});

test('the punch line is required, one sentence, and short', () => {
    const missing = fixture('ZZZA');
    delete missing.close;
    assert.ok(has(validate(missing, OPTS), 'close is required'));
    const empty = fixture('ZZZA');
    empty.close = {};
    assert.ok(has(validate(empty, OPTS), 'close.punchline is required'));
    const long = fixture('ZZZA');
    long.close.punchline = 'Kites ' + 'reward patience through every quiet stretch of the season '.repeat(2) + 'here.';
    assert.ok(has(validate(long, OPTS), 'max 90'));
    const two = fixture('ZZZA');
    two.close.punchline = 'Kites reward patience. Chasing costs more.';
    assert.ok(has(validate(two, OPTS), 'one sentence'));
    const unknown = fixture('ZZZA');
    unknown.close.subhead = 'One more line nobody asked for.';
    assert.ok(has(validate(unknown, OPTS), 'unknown field "close.subhead"'));
});

test('a copied punch line fails, and the copy rules read it', () => {
    const a = fixture('ZZZA');
    const b = fixture('ZZZB');
    b.close.punchline = a.close.punchline.replaceAll('Kites', 'Anvils');
    assert.ok(has(validateAll([a, b], OPTS), 'copies'));
    for (const bad of ['Guaranteed returns for anyone patient enough to wait here.',
                       'Kites win the last 20 trades more often than not.',
                       'Our bot waits so you never have to chase a gust.']) {
        const c = fixture('ZZZA');
        c.close.punchline = bad;
        assert.ok(validate(c, OPTS).some((e) => e.includes('close.punchline')), bad);
    }
});

test('a shadow punch line cannot sell the channel either', () => {
    const c = fixture('ZZZA');
    c.modules = { shadow: { title: 'In shadow, on purpose', body: 'This is not a live channel you can buy. The engine keeps trading it in shadow with real recorded premiums, and it earns its way back only when its own record says so.' } };
    c.faq[2] = { q: 'Can I get these alerts?', a: 'Not right now. The channel sits in shadow, so nothing fires to members. The page stays up because the honest story matters more than pretending otherwise.', symbolSpecific: true };
    c.close.punchline = 'Kites are a live channel worth waiting for this spring.';
    assert.ok(has(validateStatus(c, 'demoted'), 'close.punchline presents'));
});

test('logo display knows square and has forgotten the tile', () => {
    const c = fixture('ZZZA');
    c.logo.display = 'square';
    assert.deepEqual(validate(c, OPTS), []);
    c.logo.display = 'light-tile';
    assert.ok(has(validate(c, OPTS), 'standard, square, wide, or invert'));
});
