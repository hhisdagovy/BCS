// A missing or stale first view falls through to the existing complete-history path.
export async function snapshot(view) {
    try {
        const response = await fetch('https://api.bcs.ad/api/public/v1/' + view, {
            signal: AbortSignal.timeout(1400)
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
        return data;
    } catch { return null; }
}
