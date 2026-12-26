// Both public views consume one complete, newest-close-first ledger per refresh.
import { MEASURED_ASSUMPTIONS, runReplay, normalizeSignals, filterReplayTradesByTicker } from './bcs-replay.mjs';

export const columns = [
    'id', 'stock', 'contract_type', 'signal_title', 'status', 'strike', 'expiration',
    'premium', 'price', 'vwap', 'tp1_price', 'tp2_price', 'tp1_at', 'tp2_at',
    'exit_price', 'exit_reason', 'closed_at', 'timestamp',
    'tp1_premium', 'tp2_premium', 'tp3_premium', 'exit_premium',
    'entry_premium_real', 'entry_premium_source', 'entry_premium_origin',
    'tp1_premium_source', 'tp2_premium_source', 'tp3_premium_source', 'exit_premium_source',
    'exit_premium_origin', 'realized_pnl', 'premium_modeled', 'external_id'
].join(',');

export async function loadClosedSignals(sb) {
    const rows = [];
    const seen = new Set();
    let total;
    do {
        const { data, error, count } = await sb.from('bcs_signals')
            .select(columns, { count: 'exact' }).eq('status', 'Closed')
            .order('closed_at', { ascending: false, nullsFirst: false })
            .order('id', { ascending: true })
            .range(rows.length, rows.length + 999);
        if (error) throw error;
        total ??= count;
        if (!Number.isInteger(count) || count !== total || (!data.length && rows.length < total)) {
            throw new Error('Incomplete or changing closed history');
        }
        for (const row of data) {
            if (row.id == null || seen.has(row.id) || rows.length >= total) {
                throw new Error('Invalid closed signal page');
            }
            seen.add(row.id);
            rows.push(row);
        }
    } while (rows.length < total);
    return rows;
}

// The same complete ledger over plain PostgREST, for surfaces that
// must not depend on a third-party client library loading first. The
// completeness contract is identical to loadClosedSignals: one exact
// count across every page, no duplicate ids, no partial history. The
// backend snapshot worker already reads the ledger exactly this way.
export async function loadClosedSignalsRest({ url, key, fetchImpl = fetch }) {
    const rows = [];
    const seen = new Set();
    let total;
    do {
        const query = new URLSearchParams({
            select: columns, status: 'eq.Closed',
            order: 'closed_at.desc.nullslast,id.asc',
            limit: '1000', offset: String(rows.length),
        });
        const response = await fetchImpl(url + '/rest/v1/bcs_signals?' + query, {
            headers: { apikey: key, Prefer: 'count=exact' },
            signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error('Closed history request failed: ' + response.status);
        const count = Number(response.headers.get('content-range')?.split('/')[1]);
        const data = await response.json();
        total ??= count;
        if (!Array.isArray(data) || !Number.isInteger(count) || count !== total
            || (!data.length && rows.length < total)) {
            throw new Error('Incomplete or changing closed history');
        }
        for (const row of data) {
            if (row.id == null || seen.has(row.id) || rows.length >= total) {
                throw new Error('Invalid closed signal page');
            }
            seen.add(row.id);
            rows.push(row);
        }
    } while (rows.length < total);
    return rows;
}

export async function fetchMarketingStatsRest({ url, key, fetchImpl = fetch }) {
    const response = await fetchImpl(url + '/rest/v1/rpc/bcs_signals_marketing_stats', {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error('Marketing stats request failed: ' + response.status);
    return response.json();
}

// Terminal exits only: the one denominator for win rate, profit factor,
// edge scope and per-ticker cards. Keep in sync with the marketing-stats
// RPC migration and track-record-app.js.
export const TERMINAL_EXIT_REASONS = new Set([
    'tp3 final target', 'tp2 hit', 'tp1 hit', 'initial stop hit',
    'next-day continuation failed', 'thursday force close',
    'spy end of day close', 'trailing stop hit',
]);

// First live day for engines that flipped from shadow (mirror of
// backend/engine_weather.py LIVE_SINCE). Earlier entries are paper.
const LIVE_SINCE = { CRM: '2026-11-26', SPCX: '2026-11-26', MSFT: '2026-11-26',
    GOOGL: '2026-11-26', TSM: '2026-11-30', AMD: '2026-12-02' };

// Shadow/variant rows must never enter the public ledger. bcs_signals has
// no lane column today, so exclude on every explicit marker a row may
// carry, plus pre-flip paper entries. Absent markers = recorded live row.
export function isPublicLiveRow(row) {
    const marker = [row.mode, row.lane, row.route, row.live_shadow,
        row.variant, row.variant_label].map(v => String(v ?? '').toLowerCase());
    if (marker.some(v => v.includes('shadow') || v.includes('variant')
        || v.includes('blocked') || v.includes('paper'))) return false;
    if (row.promotion_scoring_excluded || row.reconstructed) return false;
    const since = LIVE_SINCE[String(row.stock || '').toUpperCase()];
    if (since && String(row.timestamp || '').slice(0, 10) < since) return false;
    return true;
}

export function resolvedSignals(rows) {
    return rows.filter(row => isPublicLiveRow(row)
        && String(row.exit_reason ?? '').trim());
}

export function terminalSignals(rows) {
    return resolvedSignals(rows).filter(row =>
        TERMINAL_EXIT_REASONS.has(String(row.exit_reason).trim().toLowerCase()));
}

export function publicTrades(rows) {
    return normalizeSignals(resolvedSignals(rows));
}

const days = { '1W': 7, '1M': 30, '3M': 90, '6M': 180 };
export function replayWindow(trades, ticker, timeframe) {
    const scoped = filterReplayTradesByTicker(trades, ticker);
    if (!days[timeframe] || !scoped.length) return scoped;
    const latest = scoped.reduce((end, trade) => Math.max(end, Date.parse(trade.closed_at)), 0);
    const cutoff = latest - days[timeframe] * 86400000;
    return scoped.filter(trade => Date.parse(trade.entry_at) >= cutoff);
}

// Callers pass only priceable trades. Track Record always uses recorded exits.
export function replayPortfolio(trades, startingAccount, exitMode = 'actual') {
    return runReplay(trades, {
        ...MEASURED_ASSUMPTIONS, startingAccount, exitMode, contractPricing: true, timeDecay: true
    });
}

// Round before taking the magnitude. For an integer starting account this
// keeps the signed change equal to displayed ending equity minus the start.
export function formatReplayGain(gain) {
    const rounded = Math.round(gain);
    return (rounded < 0 ? '−$' : '+$') + Math.abs(rounded).toLocaleString('en-US');
}
