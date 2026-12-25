// A missing or stale first view falls through to the existing complete-history path.
export async function snapshot(view, timeout = 1400) {
    try {
        const response = await fetch('https://api.bcs.ad/api/public/v1/' + view, {
            signal: AbortSignal.timeout(timeout)
        });
        if (response.status !== 200) return null;
        const data = await response.json();
        const age = Date.now() - data.asOf;
        if (!Number.isFinite(age) || age < -5000 || age > 30000) return null;
        if (view === 'ledger') {
            if (!Array.isArray(data.rows) || !data.rows.length || data.rows.length > 50 ||
                data.rows.some(row => row.status !== 'Closed' || !row.id ||
                    !/^[A-Z0-9.-]+$/i.test(row.stock) || !/^(Call|Put)$/i.test(row.contract_type || 'Call') ||
                    /[<>]/.test(row.exit_reason)) ||
                new Set(data.rows.map(row => row.id)).size !== data.rows.length ||
                !Array.isArray(data.models) || !data.models.every(pair => Array.isArray(pair) && pair.length === 2 &&
                    typeof pair[0] === 'string' && pair[1] && typeof pair[1] === 'object') ||
                data.summary?.startingEquity !== 10000 || !Number.isFinite(data.summary.endingEquity)) return null;
        }
        if (view === 'stats' && (!data.stats || !Number.isInteger(data.edge?.modeledCount) ||
            (data.edge.edge !== null && !Number.isFinite(data.edge.edge)) || !Number.isInteger(data.count) ||
            !Number.isFinite(Date.parse(data.latest)))) return null;
        // The simulator's complete ledger from our own API. Same row
        // hygiene as the ledger view, sized for the full closed history
        // instead of the latest fifty, and the marketing stats ride
        // along so one response paints the whole proof section.
        if (view === 'history') {
            if (!Array.isArray(data.rows) || !data.rows.length || data.rows.length > 5000 ||
                data.count !== data.rows.length ||
                data.rows.some(row => row.status !== 'Closed' || !row.id ||
                    !/^[A-Z0-9.-]+$/i.test(row.stock) || !/^(Call|Put)$/i.test(row.contract_type || 'Call') ||
                    /[<>]/.test(row.exit_reason ?? '')) ||
                new Set(data.rows.map(row => row.id)).size !== data.rows.length) return null;
            if (data.stats != null && (typeof data.stats !== 'object' || Array.isArray(data.stats) ||
                !Number.isInteger(data.stats.total_alerts) || data.stats.total_alerts < data.rows.length ||
                !Number.isInteger(data.stats.resolved) || data.stats.resolved < 0 ||
                data.stats.resolved > data.rows.length ||
                ![data.stats.profit_factor, data.stats.win_loss_ratio]
                    .every(value => value == null || Number.isFinite(value)))) return null;
        }
        return data;
    } catch { return null; }
}
