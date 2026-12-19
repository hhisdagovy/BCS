/* The shadow snapshot contract, shared by the generator and the refresh
 * script so the two can't drift on what a shadow plaque may carry.
 *
 * Shadow trades never enter the public ledger. The engine records them
 * on the production host and nothing publishes them yet, so
 * data/shadow-trades.json is a committed snapshot in the same spirit as
 * data/sizing.json: a dated read of a real source, baked in at build
 * time, refreshed on purpose rather than hoped fresh.
 *
 * The allowlist below is the privacy rule as code. One closed trade's
 * contract, timing, quoted premiums, and the plan it carried are what a
 * live page already shows. Thresholds, indicator values, scan cadence,
 * target hit stamps, hit prints, target premiums, and vendor names have
 * no field here, so an export that carries one fails the refresh instead
 * of leaking quietly into a public page.
 *
 * Hit stamps stay out for a second reason. Four of the first nine trades
 * registered a first-target hit on a print that never reached the printed
 * target, for an internal reason that can't go public. A plaque that
 * prints the target and then checks a box would look wrong to anyone who
 * does the subtraction. The plan shows what the engine set at entry, the
 * exit says what happened, and nothing in between claims anything.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const SHADOW_SNAPSHOT_PATH = join(here, 'data', 'shadow-trades.json');

export const SHADOW_TRADE_FIELDS = [
    'symbol', 'setup', 'contractType', 'strike', 'expiration',
    'entryAt', 'exitAt', 'entryUnderlying', 'exitUnderlying',
    'entryPremium', 'exitPremium', 'entryPremiumKind', 'exitPremiumKind',
    'exitReason', 'plan', 'perContract',
];
const PLAN_FIELDS = ['stop', 'tp1', 'tp2', 'tp3'];
// A premium is a recorded quote, or it's labeled an estimate from one.
// There's no third kind a page may print. Modeled premiums don't get a
// plaque at all, which is the same bar the live ledger gate sets.
export const PREMIUM_KINDS = ['recorded_midpoint', 'recorded_last', 'estimate_midpoint'];
const SETUPS = ['Call Momentum', 'Call Reversal', 'Put Momentum', 'Put Reversal', 'Call Pullback Signal'];

const positive = (v) => Number.isFinite(Number(v)) && Number(v) > 0;

export function validateShadowTrade(trade, symbol) {
    const errors = [];
    const who = symbol || trade?.symbol || 'shadow trade';
    if (!trade || typeof trade !== 'object') return [`${who}: shadow trade isn't an object`];
    for (const key of Object.keys(trade)) {
        if (!SHADOW_TRADE_FIELDS.includes(key)) {
            errors.push(`${who}: field "${key}" isn't in the public allowlist. Internal fields stay out of the snapshot, and a new public field gets added here on purpose.`);
        }
    }
    for (const key of SHADOW_TRADE_FIELDS) {
        if (!(key in trade)) errors.push(`${who}: shadow trade is missing ${key}`);
    }
    if (errors.length) return errors;
    if (trade.symbol !== who) errors.push(`${who}: trade says it's ${trade.symbol}`);
    if (!SETUPS.includes(trade.setup)) errors.push(`${who}: setup "${trade.setup}" isn't a lane name the code records`);
    if (!['Call', 'Put'].includes(trade.contractType)) errors.push(`${who}: contractType must be Call or Put`);
    if (trade.setup.startsWith('Put') !== (trade.contractType === 'Put')) {
        errors.push(`${who}: ${trade.setup} can't carry a ${trade.contractType}`);
    }
    for (const key of ['strike', 'entryUnderlying', 'exitUnderlying', 'entryPremium', 'exitPremium']) {
        if (!positive(trade[key])) errors.push(`${who}: ${key} must be a positive number, got ${trade[key]}`);
    }
    for (const key of ['entryPremiumKind', 'exitPremiumKind']) {
        if (!PREMIUM_KINDS.includes(trade[key])) {
            errors.push(`${who}: ${key} "${trade[key]}" isn't printable. Recorded quotes and labeled estimates are the whole list.`);
        }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(trade.expiration))) errors.push(`${who}: expiration must be YYYY-MM-DD`);
    // An offset is required, because a bare local time would let the
    // reader's timezone move the trade.
    for (const key of ['entryAt', 'exitAt']) {
        if (!/(Z|[+-]\d{2}:\d{2})$/.test(String(trade[key])) || !Number.isFinite(Date.parse(trade[key]))) {
            errors.push(`${who}: ${key} needs a full timestamp with an offset, got ${trade[key]}`);
        }
    }
    if (Number.isFinite(Date.parse(trade.entryAt)) && Date.parse(trade.exitAt) <= Date.parse(trade.entryAt)) {
        errors.push(`${who}: exit doesn't come after entry`);
    }
    if (!String(trade.exitReason || '').trim()) errors.push(`${who}: exitReason is empty, so the trade isn't closed`);
    const plan = trade.plan;
    if (!plan || typeof plan !== 'object') errors.push(`${who}: plan is missing`);
    else {
        for (const key of Object.keys(plan)) {
            if (!PLAN_FIELDS.includes(key)) errors.push(`${who}: plan.${key} isn't in the public allowlist`);
        }
        for (const key of PLAN_FIELDS) {
            if (!positive(plan[key])) errors.push(`${who}: plan.${key} must be a positive underlying price`);
        }
        // The plan has to point the way the contract does. A put whose
        // targets sit above entry is a transcription error, and this
        // catches it before a prospect does.
        if (PLAN_FIELDS.every((k) => positive(plan[k])) && positive(trade.entryUnderlying)) {
            const put = trade.contractType === 'Put';
            const targets = [plan.tp1, plan.tp2, plan.tp3];
            const ordered = put ? targets[0] > targets[1] && targets[1] > targets[2]
                : targets[0] < targets[1] && targets[1] < targets[2];
            if (!ordered) errors.push(`${who}: plan targets aren't in order for a ${trade.contractType}`);
            if (put ? !(plan.tp1 < trade.entryUnderlying && plan.stop > trade.entryUnderlying)
                : !(plan.tp1 > trade.entryUnderlying && plan.stop < trade.entryUnderlying)) {
                errors.push(`${who}: plan doesn't sit on the right sides of the entry underlying`);
            }
        }
    }
    if (positive(trade.entryPremium) && Number.isFinite(Number(trade.exitPremium))) {
        const computed = Math.round((Number(trade.exitPremium) - Number(trade.entryPremium)) * 10000) / 100;
        if (Math.abs(computed - Number(trade.perContract)) > 0.005) {
            errors.push(`${who}: perContract ${trade.perContract} doesn't match the premiums, which compute to ${computed}`);
        }
    }
    return errors;
}

/* Whole-file check. modeByTicker is the effective display mode, so a
 * snapshot can't keep showing a shadow trade for a symbol that has gone
 * live, and it can't invent one for a symbol the fleet doesn't run.
 * A shadow symbol missing from the snapshot isn't an error here. The
 * plaque has an honest quiet state for that, and forcing a trade into
 * existence is exactly the pressure this file shouldn't create. */
export function validateShadowSnapshot(data, { modeByTicker = null } = {}) {
    const errors = [];
    if (!data || typeof data !== 'object') return ['shadow snapshot isn\'t an object'];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data.snapshotAt || ''))) {
        errors.push('shadow snapshot needs snapshotAt as YYYY-MM-DD, because the plaque prints the date it was taken');
    }
    if (!data.byTicker || typeof data.byTicker !== 'object') return [...errors, 'shadow snapshot needs byTicker'];
    for (const [symbol, trade] of Object.entries(data.byTicker)) {
        errors.push(...validateShadowTrade(trade, symbol));
        if (modeByTicker) {
            const mode = modeByTicker[symbol];
            if (!mode) errors.push(`${symbol}: shadow snapshot carries a symbol production status doesn't know`);
            else if (mode === 'live') {
                errors.push(`${symbol}: channel is live, so its plaque reads the public ledger. Drop it from the shadow snapshot.`);
            }
        }
        if (data.snapshotAt && Date.parse(trade?.exitAt) > Date.parse(`${data.snapshotAt}T23:59:59-05:00`)) {
            errors.push(`${symbol}: trade closed after the snapshot date, so one of the two is wrong`);
        }
    }
    return errors;
}

export function loadShadowSnapshot(path = SHADOW_SNAPSHOT_PATH, opts = {}) {
    if (!existsSync(path)) return null;
    const data = JSON.parse(readFileSync(path, 'utf8'));
    const errors = validateShadowSnapshot(data, opts);
    if (errors.length) {
        throw new Error('shadow snapshot failed its contract, nothing written:\n'
            + errors.map((e) => '  ' + e).join('\n'));
    }
    return data;
}
