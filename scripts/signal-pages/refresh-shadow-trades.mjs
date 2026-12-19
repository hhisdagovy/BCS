#!/usr/bin/env node
/* Refresh data/shadow-trades.json from Forge's publisher snapshot.
 *
 *   node scripts/signal-pages/refresh-shadow-trades.mjs --from=<publisher.json>
 *   node scripts/signal-pages/refresh-shadow-trades.mjs --from=<publisher.json> --check
 *
 * Forge's engine-side publisher (PR #185, unmerged and unscheduled as of
 * December 18th, 2026) writes the latest closed shadow trade per symbol
 * in its own shape. This script is the one place that shape becomes the
 * page shape in data/shadow-trades.json. The conversion is mechanical:
 * nobody retypes a premium, a timestamp, or a target, so the committed
 * snapshot can't drift from production by a transcription slip. The
 * earlier hand-carried export in the page shape itself (snapshotAt plus
 * byTicker) still works, because both routes land on the same validator.
 *
 * The publisher shape, exactly as its December 18th, 2026 snapshot wrote
 * it (SCHEMA.md carries the field-by-field table):
 *
 *   {
 *     "schema_version": 1,
 *     "generated_at_et": "2026-12-18T22:58:57.008576-05:00",
 *     "trades": {
 *       "NVDA": {
 *         "symbol": "NVDA", "shadow": true, "status": "closed",
 *         "setup_title": "Put Momentum", "contract_type": "put",
 *         "strike": 123.0, "expiry": "2026-12-18",
 *         "entry_at_et": "2026-12-15T12:20:32-05:00",
 *         "exit_at_et": "2026-12-16T13:50:15-05:00",
 *         "underlying_at_entry": 121.29, "underlying_at_exit": 122.79,
 *         "premium_at_entry": 4.25, "premium_at_exit": 3.075,
 *         "premium_provenance": {
 *           "entry": { "source": "midpoint", "kind": "recorded" },
 *           "exit":  { "source": "midpoint", "kind": "recorded" }
 *         },
 *         "targets_at_entry": { "tp1": 118.29, "tp2": 115.89, "tp3": 112.29 },
 *         "initial_stop": 123.69, "active_stop_at_exit": 121.29,
 *         "exit_reason": "Trailing Stop Hit",
 *         "computed_pnl_per_contract": -117.5
 *       },
 *       "SOME": null
 *     }
 *   }
 *
 * A null means no closed trade the publisher can print, and that symbol
 * stays out of byTicker, so its plaque takes the quiet state.
 *
 * What the conversion drops, on purpose:
 *
 *   - active_stop_at_exit. The plaque prints the plan as it stood at
 *     entry and the exit as it happened. A trailed stop level in between
 *     is neither, and printing it would invite hit arithmetic the page
 *     deliberately doesn't claim.
 *   - shadow and status, after checking them. A row that isn't a closed
 *     shadow trade fails the refresh rather than converting quietly.
 *
 * Everything else has to be named here to survive. An unknown field at
 * any level (top, trade, provenance leg, targets) fails the refresh, the
 * same allowlist posture as the page validator, so a publisher that
 * grows a threshold, an indicator value, a hit stamp, or a vendor name
 * gets stopped at this door instead of leaking into a public page.
 * Premium provenance maps through a closed table for the same reason:
 * a modeled premium has no entry, and the refresh says so instead of
 * inventing a kind. The publisher should emit null for that symbol.
 *
 * Rules the publisher has to honor, because this script can't see them:
 *
 *   1. Latest closed trade from the main engine on that symbol, win or
 *      lose. NVDA also has a legacy shadow-put log with overlapping
 *      December trades. That log isn't the channel engine, and it never
 *      feeds this file.
 *   2. Setup comes from the lane flags on the row, not from the internal
 *      setup name, which is a template label rather than a lane.
 *   3. Nothing else rides along. The allowlists reject unknown fields,
 *      so a wide snapshot fails loudly rather than leaking.
 *
 * What this script does check: the schema version, both allowlists, lane
 * and contract agreeing, timestamps carrying an offset, exit after entry,
 * the plan sitting on the right sides of entry, perContract matching the
 * premiums, and every symbol still being shadow in production status. A
 * symbol that went live fails the refresh, because its plaque belongs to
 * the public ledger now.
 *
 * Cadence: refresh when a shadow trade closes, or weekly with the tuning
 * pass, whichever comes first. The plaque prints the snapshot date, so a
 * stale snapshot is visible rather than silent, but a plaque that says
 * "latest" through three newer trades is still worse than no plaque.
 * SCHEMA.md carries the backend route that should replace the file handoff.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHADOW_SNAPSHOT_PATH, validateShadowSnapshot } from './shadow-trades.mjs';
import { applyStatusOverrides, loadStatus, loadStatusOverrides } from './generate.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/* ---------- Forge's publisher shape -> the page shape ---------- */

const FORGE_TOP_FIELDS = ['schema_version', 'generated_at_et', 'trades'];
const FORGE_TRADE_FIELDS = [
    'symbol', 'shadow', 'status', 'setup_title', 'contract_type', 'strike',
    'expiry', 'entry_at_et', 'exit_at_et', 'underlying_at_entry',
    'underlying_at_exit', 'premium_at_entry', 'premium_at_exit',
    'premium_provenance', 'targets_at_entry', 'initial_stop',
    'active_stop_at_exit', 'exit_reason', 'computed_pnl_per_contract',
];
// Closed on purpose. A clean recorded midpoint, a recorded last traded
// price, and an estimate derived from a quote too wide for a clean
// midpoint are the three premiums a page may print, and the estimate
// gets labeled in plain words on the plaque. Anything else (modeled
// above all) stops the refresh with the symbol named.
const PROVENANCE_KINDS = new Map([
    ['midpoint/recorded', 'recorded_midpoint'],
    ['lastPrice/recorded', 'recorded_last'],
    ['estimate_midpoint/estimate', 'estimate_midpoint'],
]);

function onlyFields(obj, allowed, who) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        throw new Error(`${who} isn't an object`);
    }
    for (const key of Object.keys(obj)) {
        if (!allowed.includes(key)) {
            throw new Error(`${who}: field "${key}" isn't in the publisher allowlist. Internal fields stay out of the snapshot, and a new public field gets added here on purpose.`);
        }
    }
    for (const key of allowed) {
        if (!(key in obj)) throw new Error(`${who}: publisher snapshot is missing ${key}`);
    }
}

function premiumKind(leg, who) {
    onlyFields(leg, ['source', 'kind'], who);
    const kind = PROVENANCE_KINDS.get(`${leg.source}/${leg.kind}`);
    if (!kind) {
        throw new Error(`${who}: provenance ${leg.source}/${leg.kind} isn't printable. Recorded quotes and labeled estimates are the whole list, and the publisher should emit null for a symbol whose latest trade carries a modeled premium.`);
    }
    return kind;
}

export function convertForgeSnapshot(exported) {
    onlyFields(exported, FORGE_TOP_FIELDS, 'publisher snapshot');
    if (exported.schema_version !== 1) {
        throw new Error(`publisher snapshot schema_version ${exported.schema_version} isn't 1. Read the new shape before converting it; guessing is how a field quietly changes meaning.`);
    }
    const generated = String(exported.generated_at_et || '');
    if (!/^\d{4}-\d{2}-\d{2}T/.test(generated) || !/(Z|[+-]\d{2}:\d{2})$/.test(generated)
        || !Number.isFinite(Date.parse(generated))) {
        throw new Error(`generated_at_et needs a full timestamp with an offset, got ${generated}`);
    }
    if (!exported.trades || typeof exported.trades !== 'object' || Array.isArray(exported.trades)) {
        throw new Error('publisher snapshot needs trades, ticker to trade or null');
    }
    const byTicker = {};
    for (const [symbol, trade] of Object.entries(exported.trades)) {
        if (trade === null) continue; // no printable closed trade; quiet state
        onlyFields(trade, FORGE_TRADE_FIELDS, symbol);
        if (trade.shadow !== true || trade.status !== 'closed') {
            throw new Error(`${symbol}: publisher row isn't a closed shadow trade (shadow=${trade.shadow}, status=${trade.status})`);
        }
        onlyFields(trade.premium_provenance, ['entry', 'exit'], `${symbol}.premium_provenance`);
        onlyFields(trade.targets_at_entry, ['tp1', 'tp2', 'tp3'], `${symbol}.targets_at_entry`);
        if (!['call', 'put'].includes(trade.contract_type)) {
            throw new Error(`${symbol}: contract_type must be call or put, got ${trade.contract_type}`);
        }
        byTicker[symbol] = {
            symbol: trade.symbol,
            setup: trade.setup_title,
            contractType: trade.contract_type === 'put' ? 'Put' : 'Call',
            strike: trade.strike,
            expiration: trade.expiry,
            entryAt: trade.entry_at_et,
            exitAt: trade.exit_at_et,
            entryUnderlying: trade.underlying_at_entry,
            exitUnderlying: trade.underlying_at_exit,
            entryPremium: trade.premium_at_entry,
            exitPremium: trade.premium_at_exit,
            entryPremiumKind: premiumKind(trade.premium_provenance.entry, `${symbol} entry premium`),
            exitPremiumKind: premiumKind(trade.premium_provenance.exit, `${symbol} exit premium`),
            exitReason: trade.exit_reason,
            // The plan at entry only. active_stop_at_exit drops here.
            plan: {
                stop: trade.initial_stop,
                tp1: trade.targets_at_entry.tp1,
                tp2: trade.targets_at_entry.tp2,
                tp3: trade.targets_at_entry.tp3,
            },
            perContract: trade.computed_pnl_per_contract,
        };
    }
    return {
        // The publisher stamps Eastern time with its offset, so the date
        // the plaque prints is the date in the stamp, not a conversion.
        snapshotAt: generated.slice(0, 10),
        snapshotAtEt: generated,
        source: 'Forge engine-side publisher snapshot (schema_version 1), converted mechanically by scripts/signal-pages/refresh-shadow-trades.mjs. Shadow trades never enter the public ledger, so this committed snapshot is the page\'s source until the backend route in SCHEMA.md exists.',
        byTicker,
    };
}


export function buildSnapshot(raw, { previous = null } = {}) {
    const exported = raw && 'trades' in raw ? convertForgeSnapshot(raw) : raw;
    if (!exported?.byTicker) throw new Error('export needs the publisher shape (trades) or the page shape (byTicker). Both are in this file\'s header and in SCHEMA.md.');
    return {
        snapshotAt: exported.snapshotAt,
        snapshotAtEt: exported.snapshotAtEt || `${exported.snapshotAt} ET`,
        source: exported.source || previous?.source
            || 'Forge read of the production shadow trade logs for the main engine on each symbol. Shadow trades never enter the public ledger, so this committed snapshot is the page\'s source until a publisher exists.',
        convention: exported.convention || previous?.convention
            || 'Latest closed shadow trade per symbol, win or lose. Premiums are recorded quotes, not fills.',
        byTicker: Object.fromEntries(Object.entries(exported.byTicker).sort(([a], [b]) => a.localeCompare(b))),
    };
}

function main() {
    const args = process.argv.slice(2);
    const from = args.find((a) => a.startsWith('--from='))?.slice('--from='.length);
    if (!from) {
        throw new Error('needs --from=<export.json>. Forge exports the latest closed shadow trade per symbol from the production trade logs, in the shape this file\'s header documents. Nothing here can read production on its own.');
    }
    const exported = JSON.parse(readFileSync(resolve(from), 'utf8'));
    const previous = existsSync(SHADOW_SNAPSHOT_PATH)
        ? JSON.parse(readFileSync(SHADOW_SNAPSHOT_PATH, 'utf8')) : null;
    const snapshot = buildSnapshot(exported, { previous });
    const statusPath = join(here, 'data', 'status.json');
    const modeByTicker = existsSync(statusPath)
        ? applyStatusOverrides(loadStatus(statusPath), loadStatusOverrides()).modeByTicker : null;
    if (!modeByTicker) console.error('[shadow-trades] no data/status.json, so the live-symbol check did not run');
    const errors = validateShadowSnapshot(snapshot, { modeByTicker });
    if (errors.length) {
        errors.forEach((e) => console.error(`[shadow-trades] FAIL ${e}`));
        throw new Error(`${errors.length} problem(s) in the export. The snapshot on disk is untouched.`);
    }
    const symbols = Object.keys(snapshot.byTicker);
    const shadow = modeByTicker
        ? Object.entries(modeByTicker).filter(([, m]) => m !== 'live').map(([t]) => t) : [];
    const missing = shadow.filter((t) => !snapshot.byTicker[t]);
    if (missing.length) {
        console.log(`[shadow-trades] no closed trade for ${missing.join(', ')}. Those plaques show the quiet state, which is honest as long as it's true.`);
    }
    const moved = symbols.filter((t) => previous?.byTicker?.[t]?.exitAt !== snapshot.byTicker[t].exitAt);
    console.log(`[shadow-trades] ${symbols.length} shadow trade(s), snapshot ${snapshot.snapshotAt}`
        + (moved.length ? `, newer trade for ${moved.join(', ')}` : ', nothing moved since the last snapshot'));
    if (args.includes('--check')) {
        console.log('[shadow-trades] --check, nothing written');
        return;
    }
    writeFileSync(SHADOW_SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2) + '\n');
    console.log(`[shadow-trades] wrote ${SHADOW_SNAPSHOT_PATH}`);
    console.log('[shadow-trades] next: node scripts/signal-pages/generate.mjs, then the mirrors and the tests');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try { main(); } catch (e) { console.error(`[shadow-trades] ${e.message}`); process.exit(1); }
}
