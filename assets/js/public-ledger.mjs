// One calculation for the public default view and interactive account changes.
import { contractCostFromTrade, contractReturnFromTrade, isUsableModeledContractResult,
    filterUsableModeledTrades, filterReplayTradesByTicker, CONTRACT_MULTIPLIER } from './bcs-replay.mjs';
import { publicTrades, replayPortfolio } from './public-replay.mjs';

// Row identity is the signal id. The old timestamp+ticker+type+rounded-cost
// key collided for same-minute same-ticker trades and overwrote returns.
export function ledgerKey(row) {
    if (row && row.id != null) return 'id:' + row.id;
    return ['fallback', row?.entry_at || row?.timestamp || '',
        String(row?.ticker || row?.stock || '').toUpperCase(),
        String(row?.contract_type || '').toLowerCase(),
        row?.strike ?? '', row?.expiration ?? '',
        row?.closed_at ?? ''].join('|');
}
export function replayKey(entryAt, ticker, contractType, contractCost) {
    return [entryAt, String(ticker || '').toUpperCase(),
            String(contractType || '').toLowerCase(),
            Math.round(Number(contractCost) || 0)].join('|');
}

/* Build the per-trade replay once for the current account size. Only
   resolved signals (those with a confirmed exit_reason) are modeled. */
export function ledgerModel(rows, ticker, account) {
    const map = new Map();
    let summary = null;
    const trades = filterReplayTradesByTicker(publicTrades(rows), ticker);
    if (!trades.length) { return { map, summary }; }
    const modeledTrades = filterUsableModeledTrades(trades);
    for (const trade of trades) {
        const result = contractReturnFromTrade(trade);
        const usable = isUsableModeledContractResult(result);
        const rawKey = ledgerKey(trade);
        // Both cost keys point to one display record. Filling it once
        // updates both lookups without rescanning the entire ledger.
        const model = {
            pnl: null,
            accepted: false,
            contractReturn: usable ? result.contractReturn : null,
            contractFlag: result.flag || (usable ? 'modeled' : 'unavailable'),
            entryBasis: result.entryBasis ?? null,
            entryBasisSource: result.entryBasisSource || null,
            exitBasis: result.exitBasis ?? null,
            exitBasisSource: result.exitBasisSource || null,
        };
        map.set(rawKey, model);
    }
    if (!modeledTrades.length) { return { map, summary }; }
    const result = replayPortfolio(modeledTrades, account);
    summary = result.summary;
    for (const row of result.rows) {
        const model = map.get(ledgerKey(row));
        if (!model) continue;
        Object.assign(model, {
            pnl: row.pnl,
            modeledReturn: row.modeledReturn,
            contracts: row.contracts,
            deployed: row.deployed,
            accepted: row.accepted,
            blockReason: row.blockReason,
            contractCost: row.contractCost,
        });
    }
    return { map, summary };
}
