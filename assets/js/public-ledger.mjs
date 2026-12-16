// One calculation for the public default view and interactive account changes.
import { contractCostFromTrade, contractReturnFromTrade, isUsableModeledContractResult,
    filterUsableModeledTrades, filterReplayTradesByTicker, CONTRACT_MULTIPLIER } from './bcs-replay.mjs';
import { publicTrades, replayPortfolio } from './public-replay.mjs';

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
        const rawKey = replayKey(trade.entry_at, trade.ticker, trade.contract_type,
            Number(trade.premium) * CONTRACT_MULTIPLIER);
        const modelCost = usable ? contractCostFromTrade(trade)
            : Number(trade.premium) * CONTRACT_MULTIPLIER;
        const modelKey = replayKey(trade.entry_at, trade.ticker, trade.contract_type, modelCost);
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
        map.set(modelKey, model);
    }
    if (!modeledTrades.length) { return { map, summary }; }
    const result = replayPortfolio(modeledTrades, account);
    summary = result.summary;
    for (const row of result.rows) {
        const model = map.get(
            replayKey(row.entry_at, row.ticker, row.contract_type, row.contractCost));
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
