/* The sneak peek on a signal page: the channel's latest closed trade,
 * whatever it was. Selection is the whole honesty story here. Rows are
 * filtered to closed trades with an exit reason for this symbol, then
 * the newest close wins, so there is no code path that can skip a loss
 * and show an older winner. Open trades never qualify.
 *
 * Primary source is the public ledger snapshot the track record opens
 * with, fetched in the browser so the card updates itself when a trade
 * closes. snapshot() in public-snapshot.mjs wasn't reused: its 1.4
 * second timeout and 30 second freshness gate are tuned for a first
 * view that falls through to a full history load, while this card's
 * only fallback can't run in previews. A calmer timeout serves better.
 * The snapshot holds the 50 newest closed fleet rows, so a quiet
 * channel can be absent from it; that case asks the database directly.
 *
 * Money appears only when the premiums clear the same bar the replay
 * uses: entry at or after November 30th, 2026, a recorded quote source,
 * and a known live origin. Source and origin fields decide that gate and
 * never reach the page. No win rate, no aggregates, one trade.
 *
 * The trade sits on the page as a plaque under the engraved ticker: the
 * contract, the result, and the moments that made it, while the stock's
 * actual minute line around the trade cuts through the letters above as
 * light. That line comes from the same public bars endpoint the homepage
 * replay uses, the recorded premiums mark the moments on it, and the
 * notes at the foot of the page say which is which. The real line does
 * not wait on the premiums: a trade whose entry premium went unrecorded
 * (SPY, December 24th, 2026) still has a real stock line, and its
 * markers carry the underlying the ledger saw instead of a premium it
 * didn't. When bars don't answer, the fallback is the straight line
 * through the premiums the ledger recorded, never an invented shape,
 * and when neither exists the stage says so in plain words rather than
 * leaving the letters silently blank. One model feeds line and plaque either way, so they
 * can't disagree about the money.
 * The public ledger carries no stop price, and a stop is an underlying
 * level anyway, so no stop line gets drawn on a premium axis. The stop
 * shows up where it belongs: as the event that ended the trade, with the
 * recorded underlying price beside it.
 *
 * Shadow pages don't touch any of that. Shadow trades never enter the
 * public ledger, so the generator bakes a dated snapshot of the latest
 * closed shadow trade into the page itself, and this module reads only
 * that. There's no fall-through to the live sources, on purpose: the old
 * fallback found NVDA's September live put reversal and stood it under
 * copy saying the engine refuses put reversals. A shadow symbol with no
 * snapshot trade gets the quiet state, never somebody else's history.
 *
 * Targets appear as the plan the engine set at entry, and nowhere else.
 * Four of the first nine shadow trades registered a first-target hit on a
 * print that never reached the printed target, for an internal reason
 * that can't go public, and the live rows carry the same kind of stamp.
 * So this module renders no checkmark, no "TP1 reached," and no target
 * premium, on either kind of page. Entry and exit are what happened. The
 * exit reason carries the outcome, including a final target when the
 * trade actually ended there.
 */

const SNAPSHOT_URL = 'https://api.bcs.ad/api/public/v1/ledger';
const REAL_PREMIUM_SOURCES = new Set(['midpoint', 'lastPrice']);
const REAL_PREMIUM_ORIGINS = new Set(['moomoo_live', 'moomoo_store']);
const REAL_PREMIUM_START = Date.parse('2026-11-30T16:05:00Z');
// Needed columns only, drawn from the public replay list. The provenance
// columns ride along so the gate below can do its job on the database
// fallback too; they stop at the gate and never enter a model. The play
// columns are the plan as it stood at signal time. The touch stamps and
// touch prices aren't even requested, because the plaque makes no hit
// claim for them to support.
const COLUMNS = [
    'stock', 'contract_type', 'signal_title', 'status', 'strike', 'expiration',
    'price', 'play_stop', 'play_tp1', 'play_tp2', 'play_tp3',
    'exit_price', 'exit_reason', 'closed_at', 'timestamp',
    'tp3_premium', 'exit_premium',
    'entry_premium_real', 'entry_premium_source', 'entry_premium_origin',
    'tp3_premium_source', 'exit_premium_source',
].join(',');

/* ---------- pure selection and wording ---------- */

export function selectLatestClosed(rows, symbol) {
    if (!Array.isArray(rows)) return null;
    let best = null;
    let bestAt = -Infinity;
    for (const row of rows) {
        if (!row || row.stock !== symbol) continue;
        if (row.status !== 'Closed') continue;
        if (!String(row.exit_reason ?? '').trim()) continue;
        const at = Date.parse(row.closed_at);
        if (!Number.isFinite(at)) continue;
        if (at > bestAt) { best = row; bestAt = at; }
    }
    return best;
}

/* The exit speaks, and it's the only thing that does. A target stamp
 * partway through a trade that then trailed out under entry isn't an
 * outcome, and printing "Hit TP1" beside a loss, on a print that may not
 * have reached the printed target, is exactly the subtraction a skeptical
 * reader does. A final target stays as the engine's recorded reason for
 * closing, worded as an exit rather than a hit, because a final-target
 * exit can also print just short of the printed level. Words stay plain,
 * and an exit reason this map doesn't
 * know reads "Closed" rather than inventing a story. */
export function outcomeLabel(row) {
    const reason = String(row?.exit_reason || '');
    if (reason.includes('TP3') || reason.includes('Final Target')) return 'Final target exit';
    if (reason.includes('Trailing')) return 'Trailing stop';
    if (/Initial Stop|Immediate Stop|Continuation/.test(reason)) return 'Stopped out';
    if (/force|eod|end of day/i.test(reason)) return 'Force closed';
    return 'Closed';
}

/* The replay's bar, in full. An entry only counts as recorded when it
 * landed at or after November 30th, 2026 with a quote source and a known
 * live origin, and a leg only counts when its own source is a quote.
 * Modeled and unprovenanced values fail here, so they can't reach the
 * page's percentage or a single point on its line. */
export function realEntry(row) {
    const entry = Number(row?.entry_premium_real);
    if (!(entry > 0)) return null;
    if (!(Date.parse(row.timestamp) >= REAL_PREMIUM_START)) return null;
    if (!REAL_PREMIUM_SOURCES.has(row.entry_premium_source)) return null;
    if (!REAL_PREMIUM_ORIGINS.has(row.entry_premium_origin)) return null;
    return entry;
}

export function realLeg(row, value, source) {
    if (realEntry(row) == null || value == null) return null;
    const leg = Number(value);
    if (!Number.isFinite(leg) || leg < 0) return null;
    return REAL_PREMIUM_SOURCES.has(source) ? leg : null;
}

export function realMoney(row) {
    const entry = realEntry(row);
    const exit = realLeg(row, row?.exit_premium, row?.exit_premium_source);
    if (entry == null || exit == null) return null;
    return { entry, exit, percent: ((exit - entry) / entry) * 100 };
}

/* Setup titles are short public copy today ("Call Pullback Signal",
 * "Put Momentum"). The guard keeps it that way: anything long, marked
 * up, or naming internal machinery simply doesn't render. */
export function cleanTitle(title) {
    const text = String(title ?? '').trim();
    if (!text || text.length > 42) return null;
    if (!/^[A-Za-z][A-Za-z0-9 /&-]*$/.test(text)) return null;
    if (/\b(bot|shadow|test|debug|internal)\b/i.test(text)) return null;
    return text;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
export function ordinal(day) {
    const d = Number(day);
    const suffix = d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd'
        : d % 10 === 3 && d !== 13 ? 'rd' : 'th';
    return `${d}${suffix}`;
}

const etParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
});
export function etMoment(iso) {
    const at = new Date(iso);
    if (!Number.isFinite(at.getTime())) return null;
    const p = Object.fromEntries(etParts.formatToParts(at).map((x) => [x.type, x.value]));
    return {
        date: `${MONTHS[Number(p.month) - 1]} ${ordinal(p.day)}`,
        time: `${p.hour}:${p.minute} ${p.dayPeriod} ET`,
    };
}

export function expiryDate(value) {
    const m = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${MONTHS[Number(m[2]) - 1]} ${ordinal(m[3])}` : null;
}

// Quoted midpoints land on half cents, so $4.575 stays $4.575. Rounding it
// to $4.58 would quietly break the arithmetic beside it.
const moneyText = (n) => '$' + n.toFixed(3).replace(/0$/, '');
const strikeText = (n) => {
    const value = Number(n);
    if (!Number.isFinite(value) || n == null) return null;
    return '$' + value.toLocaleString('en-US', Number.isInteger(value)
        ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/* One model for the plaque, so tests read exactly what the page shows. */
export function cardModel(row, symbol) {
    const closed = etMoment(row.closed_at);
    const opened = etMoment(row.timestamp);
    const type = /^(Call|Put)$/i.test(row.contract_type || '')
        ? row.contract_type[0].toUpperCase() + row.contract_type.slice(1).toLowerCase() : null;
    const contract = [symbol, strikeText(row.strike), type].filter(Boolean).join(' ');
    const expiry = expiryDate(row.expiration);
    const detail = [cleanTitle(row.signal_title), expiry ? `${expiry} expiry` : null]
        .filter(Boolean).join(' · ');
    const money = realMoney(row);
    return {
        label: closed ? `Latest closed trade · ${closed.date}` : 'Latest closed trade',
        contract,
        detail,
        outcome: outcomeLabel(row),
        percent: money ? `${money.percent >= 0 ? '+' : '−'}${Math.abs(money.percent).toFixed(1)}%` : null,
        tone: money ? (money.percent >= 0 ? 'up' : 'down') : null,
        premiums: money ? `${moneyText(money.entry)} in, ${moneyText(money.exit)} out` : null,
        opened: opened ? `${opened.date}, ${opened.time}` : null,
        closed: closed ? `${closed.date}, ${closed.time}` : null,
        // Additive pieces for card layouts that set the figures
        // themselves. The joined strings above stay byte-identical,
        // because the current card and its tests read them.
        symbol,
        strike: strikeText(row.strike),
        contractType: type,
        setup: cleanTitle(row.signal_title),
        expiry,
        entryPremium: money ? moneyText(money.entry) : null,
        exitPremium: money ? moneyText(money.exit) : null,
        percentValue: money ? money.percent : null,
        openedDate: opened?.date ?? null,
        openedTime: opened?.time ?? null,
        closedDate: closed?.date ?? null,
        closedTime: closed?.time ?? null,
    };
}

/* ---------- the trade's story ----------
 *
 * Two events, because two things certainly happened: the entry and the
 * exit that ended the trade. The chart plots those recorded premiums, and
 * it only draws at all when both have one. Targets don't become events or
 * points. They ride below as the plan the engine set at entry, which is
 * true whether price got near them or not, and the real minute line shows
 * anyone who cares how close the stock actually came. Nothing gets
 * interpolated, modeled, or decorated into existence.
 */

export function exitEventLabel(row) {
    const reason = String(row?.exit_reason || '');
    if (reason.includes('TP3') || reason.includes('Final Target')) return 'Final target exit';
    if (reason.includes('Initial Stop')) return 'Initial stop hit';
    if (reason.includes('Immediate Stop')) return 'Immediate stop exit';
    if (reason.includes('Continuation')) return 'Continuation stop hit';
    if (reason.includes('Trailing')) return 'Trailing stop hit';
    if (/force/i.test(reason)) return 'Force closed';
    if (/eod|end of day/i.test(reason)) return 'Closed at the bell';
    return 'Trade closed';
}

export function durationText(from, to) {
    const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60000);
    if (!Number.isFinite(minutes) || minutes < 0) return null;
    if (minutes < 1) return 'under a minute';
    if (minutes < 90) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 48) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
    const days = Math.floor(hours / 24);
    return hours % 24 ? `${days}d ${hours % 24}h` : `${days} days`;
}

const underlyingText = (n) => {
    const value = Number(n);
    return n != null && Number.isFinite(value) && value > 0
        ? '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : null;
};

/* The plan, labeled as a plan. All four levels or none of them, because a
 * partial plan invites the reader to fill in the rest. The levels are a
 * trade fact, so they stay on the plaque. The note isn't boilerplate
 * either: it's the sentence that keeps a target from reading as a claim
 * that price reached it, and it lives with the other explanations in
 * the notes at the foot of the page. */
export function planModel(plan) {
    const levels = ['stop', 'tp1', 'tp2', 'tp3'].map((k) => underlyingText(plan?.[k]));
    if (levels.some((v) => !v)) return null;
    const [stop, tp1, tp2, tp3] = levels;
    return {
        text: `Plan at entry: stop ${stop}, targets ${tp1}, ${tp2} and ${tp3}.`,
        note: 'Targets are what the engine set before entry, not a claim that price reached them. The exit in the trade at the top is what happened.',
    };
}

export function tradeModel(row, symbol) {
    const card = cardModel(row, symbol);
    const final = /TP3|Final Target/.test(String(row.exit_reason || ''));
    const raw = [
        { key: 'entry', short: 'Entry', name: 'Signal sent', at: row.timestamp,
          underlying: row.price, premium: realEntry(row) },
        // The final target is the exit, one event rather than two stacked
        // on the same minute. Its premium is the exit premium, with the
        // target's own recorded premium as the only fallback.
        { key: 'exit', short: final ? 'Final' : 'Exit', name: exitEventLabel(row), at: row.closed_at,
          underlying: row.exit_price,
          premium: realLeg(row, row.exit_premium, row.exit_premium_source)
              ?? (final ? realLeg(row, row.tp3_premium, row.tp3_premium_source) : null) },
    ];
    const opened = Date.parse(row.timestamp), closed = Date.parse(row.closed_at);
    const entryDate = etMoment(row.timestamp)?.date;
    const events = raw
        .filter((e) => Number.isFinite(Date.parse(e.at))
            && (e.key === 'entry' || e.key === 'exit'
                || (Date.parse(e.at) >= opened && Date.parse(e.at) <= closed)))
        .map((e) => {
            const moment = etMoment(e.at);
            return {
                key: e.key, short: e.short, name: e.name,
                when: moment ? (moment.date === entryDate ? moment.time : `${moment.date} · ${moment.time}`) : null,
                underlying: underlyingText(e.underlying),
                underlyingValue: Number(e.underlying) > 0 ? Number(e.underlying) : null,
                atMs: Date.parse(e.at),
                premiumValue: e.premium,
                premium: e.premium == null ? null : moneyText(e.premium),
            };
        });
    const points = events.filter((e) => e.premiumValue != null);
    const ends = events[0]?.premiumValue != null && events.at(-1)?.premiumValue != null;
    return {
        symbol,
        contract: [card.strike, card.contractType].filter(Boolean).join(' ') || symbol,
        setup: card.setup,
        expiry: card.expiry,
        closedDate: card.closedDate,
        closedTime: card.closedTime,
        percent: card.percent,
        tone: card.tone,
        outcome: card.outcome,
        duration: durationText(row.timestamp, row.closed_at),
        events,
        openedMs: opened,
        closedMs: closed,
        points: ends && points.length >= 2 ? points : [],
        // The real line's markers are the events themselves, premium or
        // not. Gating them on recorded premiums is what blanked SPY.
        marks: events,
        hasChart: Boolean(ends && points.length >= 2),
        mode: 'live',
        kicker: 'Latest closed trade',
        framing: null,
        notes: [],
        perContract: null,
        plan: planModel({ stop: row.play_stop, tp1: row.play_tp1, tp2: row.play_tp2, tp3: row.play_tp3 }),
        sourceLine: 'Recorded premiums only, from the public ledger.',
        lineSourceLine: `The line is ${symbol} minute by minute around the trade. The figures are the recorded option premiums, from the public ledger.`,
        noChartNote: 'The ledger didn\'t record a real entry and exit premium for this one, and the minute bars didn\'t answer, so there is no honest line to draw and no honest percentage to show. The moments on the plaque are the whole record.',
    };
}

/* ---------- the shadow trade ----------
 *
 * The generator bakes one dated snapshot trade into a shadow page, and
 * this turns it into the same model shape the live plaque uses, so one
 * renderer and one line serve both. The differences are all in what the
 * plaque says about itself. It names shadow in the kicker rather than in
 * a footnote, it says nobody traded this one, and it prints the date the
 * snapshot was taken, because a snapshot that goes stale should look
 * stale instead of passing as current.
 *
 * Forge wrote the framing, and it stays Forge's wording. The kicker
 * carries its first three words, so the paragraph starts where the
 * sentence after them does.
 */

export const SHADOW_FRAMING = 'This engine isn\'t for sale and doesn\'t send alerts. It runs in shadow, recording the contract it would have taken and the premiums quoted at entry and exit, so its record builds in the open before anyone can buy it. The trade at the top of this page is the most recent one it closed, win or lose.';

export const SHADOW_CAVEAT = 'Premiums are recorded quotes, not fills, and nobody traded this one. The dollar figure comes from those quotes the same way the live ledger computes it, and nothing was banked at a target along the way.';

export function fullDate(iso) {
    const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${MONTHS[Number(m[2]) - 1]} ${ordinal(m[3])}, ${m[1]}` : null;
}

/* One leg of one of the first nine trades isn't the same kind of number as
 * the rest. COIN's exit came from a quote too wide to take a clean midpoint
 * from, so the figure keeps a small est. marker on the line and the
 * notes carry the explanation, in Forge's words. The check is
 * on the kind the snapshot carries, never on the symbol, so the next wide
 * quote gets labeled without anyone remembering to. */
export function estimateNote(trade) {
    const legs = [
        trade?.entryPremiumKind === 'estimate_midpoint' ? 'entry' : null,
        trade?.exitPremiumKind === 'estimate_midpoint' ? 'exit' : null,
    ].filter(Boolean);
    if (!legs.length) return null;
    if (legs.length === 1) {
        return `The ${legs[0]} premium is an estimate from the wide quote recorded at ${legs[0]}, not a clean midpoint. Everything else in the trade was recorded as it happened.`;
    }
    return 'Both premiums are estimates from wide quotes recorded at the time, not clean midpoints. Everything else in the trade was recorded as it happened.';
}

export function shadowTradeModel(trade, snapshotAt) {
    if (!trade || !(Number(trade.entryPremium) > 0) || !(Number(trade.exitPremium) > 0)) return null;
    const opened = Date.parse(trade.entryAt), closed = Date.parse(trade.exitAt);
    if (!Number.isFinite(opened) || !Number.isFinite(closed) || closed <= opened) return null;
    const symbol = trade.symbol;
    const entry = Number(trade.entryPremium), exit = Number(trade.exitPremium);
    const percent = ((exit - entry) / entry) * 100;
    const final = /TP3|Final Target/.test(String(trade.exitReason || ''));
    const row = { exit_reason: trade.exitReason };
    const entryDate = etMoment(trade.entryAt)?.date;
    const events = [
        // Never "signal sent." Nothing was sent, and that's the point of
        // the page.
        { key: 'entry', short: 'Entry', name: 'Shadow entry', at: trade.entryAt,
          underlying: trade.entryUnderlying, premium: entry,
          premiumEstimate: trade.entryPremiumKind === 'estimate_midpoint' },
        { key: 'exit', short: final ? 'Final' : 'Exit', name: exitEventLabel(row), at: trade.exitAt,
          underlying: trade.exitUnderlying, premium: exit,
          premiumEstimate: trade.exitPremiumKind === 'estimate_midpoint' },
    ].map((e) => {
        const moment = etMoment(e.at);
        return {
            key: e.key, short: e.short, name: e.name,
            when: moment ? (moment.date === entryDate ? moment.time : `${moment.date} · ${moment.time}`) : null,
            underlying: underlyingText(e.underlying),
            underlyingValue: Number(e.underlying) > 0 ? Number(e.underlying) : null,
            atMs: Date.parse(e.at),
            premiumValue: e.premium,
            premium: moneyText(e.premium),
            premiumEstimate: Boolean(e.premiumEstimate),
        };
    });
    const dollars = Math.round((exit - entry) * 10000) / 100;
    const taken = fullDate(snapshotAt);
    const closedMoment = etMoment(trade.exitAt);
    return {
        symbol,
        contract: [strikeText(trade.strike), trade.contractType].filter(Boolean).join(' ') || symbol,
        setup: cleanTitle(trade.setup),
        expiry: expiryDate(trade.expiration),
        closedDate: closedMoment?.date ?? null,
        closedTime: closedMoment?.time ?? null,
        percent: `${percent >= 0 ? '+' : '−'}${Math.abs(percent).toFixed(1)}%`,
        tone: percent >= 0 ? 'up' : 'down',
        outcome: outcomeLabel(row),
        duration: durationText(trade.entryAt, trade.exitAt),
        events,
        openedMs: opened,
        closedMs: closed,
        points: events,
        marks: events,
        hasChart: true,
        mode: 'shadow',
        kicker: 'Latest shadow trade',
        framing: SHADOW_FRAMING,
        notes: [estimateNote(trade), SHADOW_CAVEAT].filter(Boolean),
        perContract: `${dollars >= 0 ? '+' : '−'}$${Math.abs(dollars).toFixed(2)} per contract`,
        plan: planModel(trade.plan),
        sourceLine: `Recorded in shadow on live market data.${taken ? ` Snapshot taken ${taken}.` : ''}`,
        lineSourceLine: `The line is ${symbol} minute by minute around the trade. The figures are the option premiums quoted in shadow.${taken ? ` Snapshot taken ${taken}.` : ''}`,
        noChartNote: null,
    };
}

/* The snapshot the generator baked in, or nothing. A trade for a different
 * symbol counts as nothing, because a plaque showing the wrong name's
 * trade would be worse than a quiet one. */
export function parseShadowTrade(text, symbol) {
    if (!text) return null;
    let data;
    try { data = JSON.parse(text); } catch { return null; }
    if (!data?.trade || data.trade.symbol !== symbol) return null;
    const model = shadowTradeModel(data.trade, data.snapshotAt);
    return model ? { trade: data.trade, snapshotAt: data.snapshotAt, model } : null;
}

/* Forge's publisher, live since December 18th, 2026 (engine PR #185,
 * backend PR #892). The page prefers this route and keeps the baked
 * snapshot underneath it, because a backend outage shouldn't empty
 * nine plaques that a rebuild already filled. The conversion below
 * enforces the same gates the refresh script enforces at build time:
 * schema version, closed shadow row, lane and contract agreeing,
 * timestamps carrying an offset, the plan on the right sides of
 * entry, per-contract matching the premiums, and premium provenance
 * through a closed table where a modeled premium simply has no
 * entry. Anything unusable returns null and the baked trade stands.
 * The trailed stop drops here too, so targets can only ever render
 * as the plan set at entry. */
export const SHADOW_URL = 'https://api.bcs.ad/api/shadow/latest-trades';
const SHADOW_SETUPS = ['Call Momentum', 'Call Reversal', 'Put Momentum', 'Put Reversal', 'Call Pullback Signal'];
const SHADOW_PROVENANCE = new Map([
    ['midpoint/recorded', 'recorded_midpoint'],
    ['lastPrice/recorded', 'recorded_last'],
    ['estimate_midpoint/estimate', 'estimate_midpoint'],
]);

export function shadowTradeFromPublisher(payload, symbol) {
    if (!payload || payload.schema_version !== 1) return null;
    const generated = String(payload.generated_at_et || '');
    if (!/^\d{4}-\d{2}-\d{2}T/.test(generated) || !/(Z|[+-]\d{2}:\d{2})$/.test(generated)) return null;
    const t = payload.trades?.[symbol];
    if (!t || t.symbol !== symbol || t.shadow !== true || t.status !== 'closed') return null;
    if (!SHADOW_SETUPS.includes(t.setup_title) || !['call', 'put'].includes(t.contract_type)) return null;
    const put = t.contract_type === 'put';
    if (t.setup_title.startsWith('Put') !== put) return null;
    const kind = (leg) => SHADOW_PROVENANCE.get(`${leg?.source}/${leg?.kind}`) || null;
    const entryKind = kind(t.premium_provenance?.entry);
    const exitKind = kind(t.premium_provenance?.exit);
    if (!entryKind || !exitKind) return null;
    const trade = {
        symbol, setup: t.setup_title, contractType: put ? 'Put' : 'Call',
        strike: t.strike, expiration: t.expiry,
        entryAt: t.entry_at_et, exitAt: t.exit_at_et,
        entryUnderlying: t.underlying_at_entry, exitUnderlying: t.underlying_at_exit,
        entryPremium: t.premium_at_entry, exitPremium: t.premium_at_exit,
        entryPremiumKind: entryKind, exitPremiumKind: exitKind,
        exitReason: t.exit_reason,
        plan: { stop: t.initial_stop, tp1: t.targets_at_entry?.tp1, tp2: t.targets_at_entry?.tp2, tp3: t.targets_at_entry?.tp3 },
        perContract: t.computed_pnl_per_contract,
    };
    const positive = (v) => Number.isFinite(Number(v)) && Number(v) > 0;
    if (![trade.strike, trade.entryUnderlying, trade.exitUnderlying, trade.entryPremium, trade.exitPremium,
        trade.plan.stop, trade.plan.tp1, trade.plan.tp2, trade.plan.tp3].every(positive)) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(trade.expiration)) || !String(trade.exitReason || '').trim()) return null;
    for (const at of [trade.entryAt, trade.exitAt]) {
        if (!/(Z|[+-]\d{2}:\d{2})$/.test(String(at)) || !Number.isFinite(Date.parse(at))) return null;
    }
    if (Date.parse(trade.exitAt) <= Date.parse(trade.entryAt)) return null;
    const { stop, tp1, tp2, tp3 } = trade.plan;
    const ordered = put ? tp1 > tp2 && tp2 > tp3 : tp1 < tp2 && tp2 < tp3;
    const sides = put ? tp1 < trade.entryUnderlying && stop > trade.entryUnderlying
        : tp1 > trade.entryUnderlying && stop < trade.entryUnderlying;
    if (!ordered || !sides) return null;
    const computed = Math.round((trade.exitPremium - trade.entryPremium) * 10000) / 100;
    if (Math.abs(computed - Number(trade.perContract)) > 0.005) return null;
    const snapshotAt = generated.slice(0, 10);
    const model = shadowTradeModel(trade, snapshotAt);
    return model ? { trade, snapshotAt, model } : null;
}

async function fetchShadowTrade(symbol) {
    try {
        const response = await fetch(SHADOW_URL, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) return null;
        return shadowTradeFromPublisher(await response.json(), symbol);
    } catch { return null; }
}

/* Chart geometry, kept pure so tests can hold it to account. Points sit
 * at even event spacing rather than on a time axis, since a target ten
 * minutes in and an exit two days later would otherwise crush the story
 * into the left edge; every event keeps its real time in the list below.
 * The vertical scale always spans at least 38% of the entry premium,
 * so a small loss can't borrow the drama of a big one. Segments are
 * straight, because a curve would invent the minutes in between. */
export function chartGeometry(points, { width = 248, height = 156, top = 24, bottom = height - 26, left = 16, right = width - 16 } = {}) {
    const entry = points[0].premiumValue;
    const values = points.map((p) => p.premiumValue);
    // At least 38% of the entry from top to bottom, centered on what
    // actually happened, so the slope means the same thing on every page.
    const seen = Math.max(...values) - Math.min(...values);
    const span = Math.max(seen * 1.14, entry * 0.38);
    const middle = (Math.max(...values) + Math.min(...values)) / 2;
    const low = middle - span / 2, high = middle + span / 2;
    const x = (i) => points.length === 1 ? width / 2 : left + (right - left) * (i / (points.length - 1));
    const y = (v) => bottom - (bottom - top) * ((v - low) / (high - low));
    const coords = points.map((p, i) => ({ ...p, x: x(i), y: y(p.premiumValue) }));
    const segments = coords.slice(1).map((p, i) => ({
        x1: coords[i].x, y1: coords[i].y, x2: p.x, y2: p.y,
        tone: p.premiumValue > coords[i].premiumValue ? 'up'
            : p.premiumValue < coords[i].premiumValue ? 'down' : 'flat',
    }));
    return { width, height, coords, segments, baselineY: y(entry), top, bottom };
}


/* ---------- the real line ----------
 *
 * The bars endpoint is the backend's public replay route, the same one
 * the homepage draws its historical play from: one-minute underlying
 * bars for one session, no auth, cached on the server. A trade that ran
 * overnight needs its sessions fetched side by side, and the window
 * keeps a little of the session on either side so the trade sits in its
 * own weather instead of starting at the edge of the frame.
 *
 * Honesty rules, because a real line can still lie by presentation:
 * closes only, joined straight minute to minute, no smoothing curve.
 * A gap in the bars breaks the path rather than getting drawn across,
 * and the overnight break takes visible width, so a Tuesday exit never
 * pretends to follow Monday's last minute directly. Markers sit on the
 * line at the minute they happened in, because the line is minute
 * closes and a mid-minute print isn't on it; the figures beside them
 * carry the exact record. */

const BARS_URL = 'https://api.bcs.ad/api/replay/bars';
const MINUTE = 60000;
const etDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

/* Weekday sessions from a few calendar days before entry to a few after
 * exit. The padding days only exist so context can reach the prior or
 * next session when a trade hugs the bell; holidays and empty sessions
 * just return nothing and drop out. Sessions that haven't happened yet
 * don't get asked for at all, since the bars route answers a future date
 * with a 400 and a fresh trade would collect two of them on every load. */
export function barDates(openedMs, closedMs, nowMs = Date.now()) {
    if (!Number.isFinite(openedMs) || !Number.isFinite(closedMs) || closedMs < openedMs) return [];
    if (closedMs - openedMs > 14 * 86400000) return [];
    const dates = [];
    const first = Date.parse(etDay.format(openedMs - 4 * 86400000) + 'T12:00:00Z');
    const last = Math.min(Date.parse(etDay.format(closedMs + 4 * 86400000) + 'T12:00:00Z'),
        Date.parse(etDay.format(nowMs) + 'T12:00:00Z'));
    for (let ms = first; ms <= last; ms += 86400000) {
        const day = new Date(ms).getUTCDay();
        if (day !== 0 && day !== 6) dates.push(new Date(ms).toISOString().slice(0, 10));
    }
    return dates;
}

/* Raw bars arrive as [time, open, high, low, close, volume]. Anything
 * malformed drops out rather than getting repaired. The window is the
 * trade's own minutes plus context scaled to the trade: a ten-minute
 * stop-out keeps twelve minutes either side, a long runner keeps more,
 * and context never grows large enough to demote the trade to a detail
 * in its own picture. */
export function barWindow(rawBars, openedMs, closedMs) {
    const byTime = new Map();
    for (const bar of Array.isArray(rawBars) ? rawBars : []) {
        if (!Array.isArray(bar) || bar.length < 5 || !bar.slice(0, 5).every(Number.isFinite)) continue;
        const [time, open, high, low, close] = bar;
        if (low <= 0 || high < Math.max(open, close) || low > Math.min(open, close)) continue;
        byTime.set(time, { time, close });
    }
    const bars = [...byTime.values()].sort((a, b) => a.time - b.time);
    const start = bars.findIndex((b) => b.time + MINUTE > openedMs);
    const end = bars.findLastIndex((b) => b.time < closedMs);
    if (start < 0 || end < start) return null;
    const trade = end - start + 1;
    const context = Math.min(60, Math.max(12, Math.round(trade * 0.45)));
    const from = Math.max(0, start - context), to = Math.min(bars.length - 1, end + context);
    const window = bars.slice(from, to + 1);
    // A line needs a trade inside it and enough minutes to be a line.
    if (window.length < 8) return null;
    return { bars: window, tradeFrom: start - from, tradeTo: end - from };
}

/* Geometry for the real line. The x axis counts trading minutes, not
 * wall time, because an overnight trade on a clock axis would spend
 * most of the frame on a closed market. Gaps still cost width, capped,
 * so the break between sessions is visible without taking over. */
export function realLineGeometry(window, model, { width = 1000, height = 380, top = 84, bottom = 308, left = 36, right = width - 36 } = {}) {
    const { bars, tradeFrom, tradeTo } = window;
    const units = [0];
    for (let i = 1; i < bars.length; i++) {
        const gap = Math.round((bars[i].time - bars[i - 1].time) / MINUTE) - 1;
        units.push(units[i - 1] + 1 + (gap > 0 ? Math.min(10, 2 + gap / 60) : 0));
    }
    const total = units.at(-1) || 1;
    const marks = (model.marks ?? model.points).filter((p) => p.underlyingValue != null);
    // The scale belongs to the line alone. Recorded prices used to widen
    // it too, which stretched the frame for dots that no longer sit at
    // those heights.
    const values = bars.map((b) => b.close);
    const seen = Math.max(...values) - Math.min(...values);
    const span = Math.max(seen * 1.18, Math.max(...values) * 0.0025);
    const middle = (Math.max(...values) + Math.min(...values)) / 2;
    const x = (u) => left + (right - left) * (u / total);
    const y = (v) => bottom - (bottom - top) * ((v - (middle - span / 2)) / span);
    const coords = bars.map((b, i) => ({ ...b, x: x(units[i]), y: y(b.close) }));
    // A moment sits ON the line, at the point of the minute it happened
    // in. The old placement put the dot at the ledger's recorded price
    // and slid its x halfway toward the next bar by the timestamp's
    // seconds, and that detached it visibly, because a bar's point is
    // its close: META entered at $676.61 at 10:20:32, almost exactly the
    // 10:19 bar's $676.575 close, but the dot landed between the 10:20
    // and 10:21 closes around $677.4, a full dollar under the line. The
    // line is minute closes, so its markers belong to minutes. The
    // labels keep the recorded premiums and the plaque keeps the
    // recorded underlying, which is where the exact record lives; the
    // line never bends to meet a mid-minute print. A timestamp inside a
    // gap (the bell, a halt) takes the nearest minute that traded.
    const pointAt = (ms) => {
        let best = coords[0];
        for (const c of coords) {
            if (ms >= c.time && ms < c.time + MINUTE) return c;
            if (Math.abs(c.time + MINUTE / 2 - ms) < Math.abs(best.time + MINUTE / 2 - ms)) best = c;
        }
        return best;
    };
    const points = marks.map((p) => { const c = pointAt(p.atMs); return { ...p, x: c.x, y: c.y, barTime: c.time }; });
    return { width, height, coords, tradeFrom, tradeTo, points };
}

/* One path string per stretch, broken wherever the bars break. A single
 * isolated minute can't draw a segment, so it doesn't pretend to. */
export function linePath(coords, from, to) {
    const n = (v) => Math.round(v * 10) / 10;
    let d = '', open = false;
    for (let i = from; i <= to; i++) {
        const gap = i > from && coords[i].time - coords[i - 1].time > MINUTE * 1.5;
        if (!open || gap) { d += `M${n(coords[i].x)} ${n(coords[i].y)}`; open = true; }
        else d += `L${n(coords[i].x)} ${n(coords[i].y)}`;
    }
    return d;
}

export async function fetchBars(symbol, openedMs, closedMs, { fetchFn = fetch } = {}) {
    const dates = barDates(openedMs, closedMs);
    if (!dates.length) return null;
    const results = await Promise.all(dates.map(async (date) => {
        try {
            const query = new URLSearchParams({ symbol, date });
            const response = await fetchFn(`${BARS_URL}?${query}`, { signal: AbortSignal.timeout(9000) });
            if (!response.ok) return [];
            const data = await response.json();
            return Array.isArray(data?.bars) && data.symbol === symbol && data.date === date ? data.bars : [];
        } catch { return []; }
    }));
    const raw = results.flat();
    return raw.length ? barWindow(raw, openedMs, closedMs) : null;
}

/* ---------- data ---------- */

async function snapshotRows() {
    const response = await fetch(SNAPSHOT_URL, { signal: AbortSignal.timeout(6000) });
    if (response.status !== 200) throw new Error(`snapshot ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data?.rows)) throw new Error('snapshot shape');
    return data.rows;
}

async function databaseRows(symbol) {
    const { getSupabase } = await import('/src/lib/supabase-browser.js');
    const sb = await getSupabase();
    const { data, error } = await sb.from('bcs_signals')
        .select(COLUMNS).eq('status', 'Closed').eq('stock', symbol)
        .not('exit_reason', 'is', null)
        .order('closed_at', { ascending: false, nullsFirst: false })
        .limit(5);
    if (error) throw error;
    return data || [];
}

/* Returns { row }, { empty: true } only when a source actually answered
 * that the channel has no closed trade, or { error: true } when nothing
 * could answer. An absent symbol in a fleet snapshot proves nothing on
 * its own, so it never becomes an empty claim by itself. */
export async function loadLatest(symbol, { snapshot = snapshotRows, database = databaseRows } = {}) {
    try {
        const row = selectLatestClosed(await snapshot(), symbol);
        if (row) return { row };
    } catch { /* the database gets its turn */ }
    try {
        const rows = await database(symbol);
        const row = selectLatestClosed(rows, symbol);
        return row ? { row } : { empty: true };
    } catch {
        return { error: true };
    }
}

/* ---------- rendering ---------- */

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}

const NO_PREMIUM = 'No recorded premium for this trade, so there is no honest percentage to show.';

/* An estimate is a fact about the figure, so the figure itself carries
 * the marker wherever it prints. The explanation can live in the notes.
 * The reader shouldn't have to reach the foot of the page to learn the
 * number at the top wasn't a clean midpoint. */
export const premiumLabel = (point) => point.premiumEstimate ? `${point.premium} est.` : point.premium;

/* The explanations, as one deduplicated set for the notes at the foot of
 * the page. The plaque holds the trade; this holds everything a reader
 * needs to read it honestly. Rows only exist for things the page
 * actually shows, so a trade with no plan gets no plan note and a live
 * page never carries shadow's quotes-not-fills language. Line kind
 * matters for the same reason: the note describes the line that drew,
 * the real minutes or the recorded points, never the one that didn't.
 *
 * Shadow's old stage-risk sentence doesn't appear here. The framing
 * already says latest, win or lose, and the quotes note already says
 * nobody traded it, so repeating both in a third row would be the legal
 * dump this section replaced. Risk itself stays in the HTML. */
export function tradeNotes(model, lineKind = 'none') {
    if (!model) return [];
    const rows = [];
    const add = (label, text) => { if (text && !rows.some((row) => row.text === text)) rows.push({ label, text }); };
    if (model.mode === 'shadow') {
        add('In shadow', model.framing);
        for (const note of model.notes || []) add(/estimate/.test(note) ? 'The estimate' : 'The quotes', note);
    } else {
        add('The trade', 'The trade at the top of this page is one trade, the latest to close, win or lose.');
    }
    if (lineKind === 'real') add('The line', model.hasChart ? model.lineSourceLine
        : `The line is ${model.symbol} minute by minute around the trade. The ledger didn't record a real entry and exit premium for this one, so a marker with no recorded premium carries the ${model.symbol} price the ledger saw and there is no honest percentage to show.`);
    else if (!model.hasChart && model.noChartNote) add('No line', model.noChartNote);
    else if (lineKind === 'points') add('The line', model.mode === 'shadow'
        ? `The line joins the premiums quoted at entry and exit. ${model.sourceLine}`
        : 'The line joins the recorded entry and exit premiums, from the public ledger.');
    if (model.hasChart && !model.percent) add('The percentage', NO_PREMIUM);
    if (model.plan) add('The plan', model.plan.note);
    return rows;
}

function renderTradeNotes(stage, model, lineKind) {
    const list = stage.closest('main')?.querySelector('[data-notes-list]');
    if (!list) return;
    list.querySelectorAll('[data-trade-note]').forEach((row) => row.remove());
    const risk = list.querySelector('[data-notes-risk]');
    for (const note of tradeNotes(model, lineKind)) {
        const row = el('div');
        row.dataset.tradeNote = '';
        row.append(el('dt', null, note.label), el('dd', null, note.text));
        list.insertBefore(row, risk);
    }
}

/* The recorded points as light across the letters. One geometry, because
 * one hero survived the prototype rounds, and the scale rule inside
 * chartGeometry never bends, so the line can't borrow drama the trade
 * didn't have. The light pools where the ledger actually recorded a
 * premium and stays a hairline in between, and every point keeps its
 * premium, because light with no numbers on it would be decoration. */
const LIGHT_SCENE = { width: 1000, height: 380, top: 92, bottom: 300, left: 82, right: 918,
      passes: ['sg-light-halo', 'sg-light-glow', 'sg-light-core'], dot: 5.5, dotHalo: 24 };

function lightLine(model) {
    const scene = LIGHT_SCENE;
    const g = chartGeometry(model.points, scene);
    const n = (v) => Math.round(v * 10) / 10;
    const pass = (name) => g.segments.map((s, i) =>
        `<path class="${name} is-${s.tone}" style="--i:${i}" pathLength="100" d="M${n(s.x1)} ${n(s.y1)}L${n(s.x2)} ${n(s.y2)}"/>`).join('');
    const points = g.coords.map((p, i) => {
        const anchor = i === 0 ? 'start' : i === g.coords.length - 1 ? 'end' : 'middle';
        // Labels sit clear of the line: above a point the line falls away
        // from, below one it climbs away from. The exit of a loss gets its
        // label underneath, where the letters have gone dark.
        const next = g.coords[i + 1], prev = g.coords[i - 1];
        const below = next ? next.y < p.y : prev ? prev.y < p.y : false;
        const valueY = below ? p.y + 46 : p.y - 36;
        const nameY = below ? p.y + 78 : p.y - 70;
        return `<g class="sg-light-point" style="--i:${i}">`
            + `<circle class="sg-light-dot-halo" cx="${n(p.x)}" cy="${n(p.y)}" r="${scene.dotHalo}"/>`
            + `<circle class="sg-light-dot" cx="${n(p.x)}" cy="${n(p.y)}" r="${scene.dot}"/>`
            + `<text class="sg-light-value" x="${n(p.x)}" y="${n(valueY)}" text-anchor="${anchor}">${premiumLabel(p)}</text>`
            + `<text class="sg-light-name" x="${n(p.x)}" y="${n(nameY)}" text-anchor="${anchor}">${p.short.toUpperCase()}</text></g>`;
    }).join('');
    const holder = el('div', 'sg-engraving-line');
    holder.innerHTML = `<svg viewBox="0 0 ${scene.width} ${scene.height}" role="img" preserveAspectRatio="none">`
        + scene.passes.map(pass).join('') + points + '</svg>';
    holder.querySelector('svg').setAttribute('aria-label',
        'Recorded premium path: ' + model.points.map((p) => `${p.short} ${premiumLabel(p)}, ${p.when}`).join('; ') + '.');
    return holder;
}


/* The real line through the letters. Context minutes stay a dim warm
 * hairline, the trade's own minutes carry the light in the result's
 * tone, and the recorded premiums mark the moments at their real height
 * on the stock. The line is the stock and the figures are the option,
 * and the notes at the foot of the page say so in plain words. */
function realLightLine(model, window) {
    const g = realLineGeometry(window, model, LIGHT_SCENE);
    const n = (v) => Math.round(v * 10) / 10;
    const tone = model.tone || 'flat';
    const context = linePath(g.coords, 0, g.tradeFrom) + linePath(g.coords, g.tradeTo, g.coords.length - 1);
    const trade = linePath(g.coords, g.tradeFrom, g.tradeTo);
    const points = g.points.map((pt, i) => {
        const anchor = pt.x < 150 ? 'start' : pt.x > 850 ? 'end' : 'middle';
        // Labels take the side with room, and entry and exit of a short
        // trade lean apart when they'd otherwise stack: the first moment
        // keeps the top, the last takes the bottom when they're close.
        const close = g.points.length > 1 && Math.abs(g.points.at(-1).x - g.points[0].x) < 360;
        let below = pt.y < 170;
        if (close && i === 0) below = false;
        if (close && i === g.points.length - 1) below = true;
        if (pt.y < 108) below = true;
        if (pt.y > 292) below = false;
        if (close && g.points.length === 2) below = i === 1 ? pt.y < 300 : pt.y < 96;
        const valueY = below ? pt.y + 48 : pt.y - 38;
        const nameY = below ? pt.y + 80 : pt.y - 72;
        const label = pt.premium ? premiumLabel(pt) : pt.underlying;
        return `<g class="sg-light-point" style="--i:${0.6 + i * 0.5}">`
            + `<circle class="sg-light-dot-halo" cx="${n(pt.x)}" cy="${n(pt.y)}" r="${LIGHT_SCENE.dotHalo}"/>`
            + `<circle class="sg-light-dot" cx="${n(pt.x)}" cy="${n(pt.y)}" r="${LIGHT_SCENE.dot}"/>`
            + `<text class="sg-light-value" x="${n(pt.x)}" y="${n(valueY)}" text-anchor="${anchor}">${label}</text>`
            + `<text class="sg-light-name" x="${n(pt.x)}" y="${n(nameY)}" text-anchor="${anchor}">${pt.short.toUpperCase()}</text></g>`;
    }).join('');
    const holder = el('div', 'sg-engraving-line is-real');
    holder.innerHTML = `<svg viewBox="0 0 ${LIGHT_SCENE.width} ${LIGHT_SCENE.height}" role="img" preserveAspectRatio="none">`
        + `<path class="sg-light-context" style="--i:0" pathLength="100" d="${context}"/>`
        + LIGHT_SCENE.passes.map((name) =>
            `<path class="${name} is-${tone}" style="--i:0.35" pathLength="100" d="${trade}"/>`).join('')
        + points + '</svg>';
    holder.querySelector('svg').setAttribute('aria-label',
        `${model.symbol} minute by minute around the trade, with the trade itself lit. `
        + g.points.map((pt) => pt.premium
            ? `${pt.short} premium ${premiumLabel(pt)}, ${pt.when}`
            : `${pt.short} ${model.symbol} ${pt.underlying}, ${pt.when}`).join('; ') + '.');
    return holder;
}

/* The recorded moments, threaded on one vertical hairline of light. The
 * thread is the same material as the line through the letters above,
 * which is what makes the plaque part of the engraving instead of a
 * table under it: each moment is a lit point, the name and its time read
 * toward the thread from the left, and the underlying the ledger saw
 * answers from the right. The thread itself fades in above the first
 * point and out below the last, so it never ends on an edge. */
function eventThread(model) {
    const thread = el('ol', 'sg-thread');
    model.events.forEach((event, i) => {
        const row = el('li', `sg-moment is-${event.key}`);
        row.style.setProperty('--i', i);
        const what = el('span', 'sg-moment-what');
        what.append(el('strong', null, event.name));
        const under = [event.when, event.premium ? null : 'premium not recorded'].filter(Boolean).join(' · ');
        if (under) what.append(el('small', null, under));
        row.append(what, el('i', 'sg-moment-point'));
        if (event.underlying) {
            const price = el('span', 'sg-moment-price');
            price.append(el('strong', null, event.underlying), el('small', null, model.symbol));
            row.append(price);
        }
        thread.append(row);
    });
    return thread;
}

/* The plaque: one trade set in type, in the same pool of light as the
 * engraving. The kicker stays small and tracked, the contract carries
 * the page's one big serif number with the result beside it, and the
 * setup reads as a quiet italic line under them, the way a caption sits
 * under a title. Then the thread. A sparse ten-minute stop-out gets
 * exactly this much air, which is why it reads as finished rather than
 * broken, and a four-event runner just gives the thread more points. */
function renderPlaque(plaque, model) {
    const kicker = el('p', 'sg-plaque-kicker');
    kicker.append(el('span', null,
        model.closedDate ? `${model.kicker} · ${model.closedDate}` : model.kicker));
    if (model.duration) kicker.append(el('span', 'sg-plaque-duration', `${model.duration} open`));

    const main = el('div', 'sg-plaque-main');
    main.append(el('p', 'sg-plaque-contract', model.contract));
    if (model.percent) main.append(el('p', `sg-plaque-pct is-${model.tone}`, model.percent));
    else main.append(el('p', 'sg-plaque-outcome-only', model.outcome));

    const detail = el('p', 'sg-plaque-detail');
    const bits = [model.percent ? model.outcome : null, model.setup,
        model.expiry ? `${model.expiry} expiry` : null, model.perContract].filter(Boolean);
    // Each fact holds together when the caption wraps on a phone, and the
    // dot rides with the fact before it, so no line ever opens on one.
    bits.forEach((bit, i) => {
        if (i) detail.append(document.createTextNode(' '));
        const text = i < bits.length - 1 ? `${bit} ·` : bit;
        detail.append(i === 0 && model.percent ? el('strong', 'sg-plaque-bit', text) : el('span', 'sg-plaque-bit', text));
    });

    plaque.replaceChildren(
        el('span', 'sg-plaque-rule'), kicker,
        // Shadow still says what it is before it shows a number, in one
        // short line of label type. The framing paragraph moved to the
        // notes, but a reader who never reaches the foot of the page has
        // still read that this isn't for sale and sends nothing.
        ...(model.mode === 'shadow' ? [el('p', 'sg-plaque-shadow-line', 'Not for sale · No alerts')] : []),
        main,
        ...(bits.length ? [detail] : []),
        eventThread(model),
        // The plan is a trade fact, so the levels stay. The sentence
        // explaining targets lives in the notes with the rest.
        ...(model.plan ? [el('p', 'sg-plaque-plan', model.plan.text)] : []),
    );
}

/* Empty and unreachable are finished plaques, not holes. The engraving
 * above is already lit; the plaque just says the honest thing in the same
 * type the trade would have used. */
/* Shadow gets its own honest quiet state, and it changed once shadow
 * trades started standing on plaques. The old copy said shadow trades
 * never enter the public ledger and left it there, which was true and
 * useless: it read as a reason the page would always be empty. Now the
 * empty case means one specific thing, that the snapshot behind this page
 * holds no closed trade for the name, and the copy says that plus what
 * will replace it. It still never borrows a live trade to fill the space. */
export function quietCopy(empty, mode) {
    if (mode === 'shadow') return {
        kicker: 'Latest shadow trade',
        title: 'No shadow trade stands here yet.',
        body: 'This engine isn\'t for sale and doesn\'t send alerts. It runs in shadow, recording the contract it would have taken and the premiums quoted at entry and exit, and the snapshot behind this page holds no closed trade for it yet. When one closes, it\'ll stand here exactly as it happened, win or lose, with recorded quotes rather than fills.',
    };
    if (!empty) return {
        kicker: 'Latest closed trade',
        title: 'The ledger isn\'t answering.',
        body: 'The latest closed trade will be back here on its own. Nothing here gets filled in from memory.',
    };
    return {
        kicker: 'Latest closed trade',
        title: 'Nothing has closed yet.',
        body: 'When the first trade closes, it will stand here exactly as it happened, win or lose.',
    };
}

function renderPlaqueQuiet(plaque, empty, mode) {
    const copy = quietCopy(empty, mode);
    plaque.replaceChildren(
        el('span', 'sg-plaque-rule'),
        el('p', 'sg-plaque-kicker', copy.kicker),
        el('p', 'sg-plaque-quiet-title', copy.title),
        el('p', 'sg-plaque-quiet', copy.body),
    );
}

/* The line draws itself once, when the stage first enters view. An
 * observer that unobserves on the first hit can't trap or shake a scroll,
 * and reduced motion gets the finished line straight away in CSS. */
function watchStage(stage) {
    if (!stage || stage.classList.contains('is-drawn')) return;
    if (typeof IntersectionObserver === 'undefined') { stage.classList.add('is-drawn'); return; }
    const observer = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        stage.classList.add('is-drawn');
    }, { threshold: 0.12 });
    observer.observe(stage);
}

/* The real minute line when the bars endpoint answers, the recorded-points
 * line when it doesn't. There is no third option, because a shape between
 * those two would be invented. The bars route is public and keyed by symbol
 * and session, so it serves a shadow trade's dates exactly as it serves a
 * live one's. It reports which line drew, because the notes have to
 * describe that one and not the other. */
async function drawLine(stage, plaque, model, symbol) {
    const window = await fetchBars(symbol, model.openedMs, model.closedMs).catch(() => null);
    if (window) {
        stage.querySelector('[data-light-scene]')?.append(realLightLine(model, window));
        return 'real';
    }
    if (model.hasChart) {
        stage.querySelector('[data-light-scene]')?.append(lightLine(model));
        return 'points';
    }
    // Neither source can draw honestly. Say so on the stage itself, not
    // only in the footnotes, so the letters never read as a loading bug.
    stage.classList.add('is-quiet');
    stage.querySelector('[data-light-scene]')?.append(el('p', 'sg-engraving-noline',
        'No honest line to draw for this one: no recorded entry and exit premium, and the minute bars didn\'t answer.'));
    return 'none';
}

async function fill(stage) {
    const symbol = stage.dataset.symbol;
    const mode = stage.dataset.channelMode === 'shadow' ? 'shadow' : 'live';
    const plaque = stage.querySelector('[data-plaque]');
    if (!symbol || !plaque) return;
    if (mode === 'shadow') {
        // The live publisher route first, the baked snapshot under it,
        // the quiet state only if neither holds a trade. This branch
        // still can't reach loadLatest at all, so no live row can ever
        // stand on a shadow plaque. A payload older than the baked
        // trade loses to the baked trade, because "latest" shouldn't
        // go backwards when a cron stalls.
        const baked = parseShadowTrade(stage.querySelector('[data-shadow-trade]')?.textContent, symbol);
        const live = await fetchShadowTrade(symbol);
        const chosen = live && (!baked || live.model.closedMs >= baked.model.closedMs) ? live : baked;
        if (chosen) {
            renderPlaque(plaque, chosen.model);
            renderTradeNotes(stage, chosen.model, await drawLine(stage, plaque, chosen.model, symbol));
        } else {
            stage.classList.add('is-quiet');
            renderPlaqueQuiet(plaque, true, mode);
        }
        watchStage(stage);
        return;
    }
    const result = await loadLatest(symbol);
    if (result.row) {
        const model = tradeModel(result.row, symbol);
        renderPlaque(plaque, model);
        // The real line draws even without recorded premiums; only a
        // trade with neither bars nor premiums goes quiet, and then the
        // stage itself says why.
        renderTradeNotes(stage, model, await drawLine(stage, plaque, model, symbol));
    } else {
        stage.classList.add('is-quiet');
        renderPlaqueQuiet(plaque, result.empty, mode);
    }
    watchStage(stage);
}

if (typeof document !== 'undefined') {
    for (const stage of document.querySelectorAll('[data-latest-trade]')) fill(stage);
}
