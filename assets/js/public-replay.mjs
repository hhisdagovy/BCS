// Both public views consume one complete, newest-close-first ledger per refresh.
import { MEASURED_ASSUMPTIONS, runReplay, normalizeSignals, filterReplayTradesByTicker } from './bcs-replay.mjs';

export const columns = [
    'id', 'stock', 'contract_type', 'signal_title', 'status', 'strike', 'expiration',
    'premium', 'price', 'vwap', 'tp1_price', 'tp2_price', 'tp1_at', 'tp2_at',
    'exit_price', 'exit_reason', 'closed_at', 'timestamp',
    'tp1_premium', 'tp2_premium', 'tp3_premium', 'exit_premium',
    'entry_premium_real', 'entry_premium_source', 'entry_premium_origin',
    'tp1_premium_source', 'tp2_premium_source', 'tp3_premium_source', 'exit_premium_source'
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

export function resolvedSignals(rows) {
    return rows.filter(row => String(row.exit_reason ?? '').trim());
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
