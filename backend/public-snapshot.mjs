// Run in a worker process with only the public Supabase configuration.
import { createHash } from 'node:crypto';
import { columns, resolvedSignals, publicTrades } from '../assets/js/public-replay.mjs';
import { ledgerModel, replayKey } from '../assets/js/public-ledger.mjs';
import { aggregateModeledContractEdge, CONTRACT_MULTIPLIER } from '../assets/js/bcs-replay.mjs';
import { openingRecord, fields } from '../assets/js/pages/index-opening.mjs';
import { tradingDates } from '../assets/js/pages/index-play.mjs?v=20261212-archive';

const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const base = process.env.VITE_SUPABASE_URL;
const asOf = Date.now();
async function read(path, options = {}) {
    const res = await fetch(base + '/rest/v1/' + path, {
        method: options.method, signal: AbortSignal.timeout(6000),
        headers: {apikey: key, Prefer: 'count=exact'}
    });
    if (!res.ok) throw Error('Public data unavailable');
    return {data: await res.json(), count: Number(res.headers.get('content-range')?.split('/')[1])};
}

async function history() {
    const rows = [];
    let count;
    do {
        const query = new URLSearchParams({
            select: columns + ',play_entry,play_stop,play_tp1,play_tp2,play_tp3',
            status: 'eq.Closed', order: 'closed_at.desc.nullslast,id.asc',
            limit: '1000', offset: String(rows.length)
        });
        const page = await read('bcs_signals?' + query);
        count ??= page.count;
        if (!Number.isInteger(count) || page.count !== count || !page.data.length) throw Error('Incomplete ledger');
        rows.push(...page.data);
    } while (rows.length < count);
    if (rows.length !== count || rows.some(r => !r.id) || new Set(rows.map(r=>r.id)).size !== count) throw Error('Ledger changed');
    return rows;
}

const [rows, marketing] = await Promise.all([history(), read('rpc/bcs_signals_marketing_stats', {method:'POST'})]);
const {total_alerts, resolved, profit_factor, win_loss_ratio} = marketing.data;
const candidate = rows.find(r => r.exit_reason === 'TP3 Final Target' &&
    Date.parse(r.timestamp) >= asOf - 75 * 86400000 && openingRecord(r));
const record = candidate && openingRecord(candidate);
// Include the rolling chart cutoff and every input, including historical edits.
const digest = createHash('sha256').update(JSON.stringify([rows, marketing.data, candidate?.id])).digest('hex');
if (digest === process.env.PREVIOUS_DIGEST) {
    console.log(JSON.stringify({asOf, unchanged: true}));
    process.exit(0);
}
const closed = resolvedSignals(rows);
const stats = {total_alerts, resolved, profit_factor, win_loss_ratio};
const {edge, modeledCount} = aggregateModeledContractEdge(publicTrades(rows));
const {map, summary} = ledgerModel(rows, 'ALL', 10000);
function pick(row, list) {
    return Object.fromEntries(list.split(',').map(key => [key, row[key]]));
}
const latest = rows.slice(0, 50).map(row => pick(row, columns));
const lastClose = closed.reduce((ms, r) => Math.max(ms,
    Date.parse(r.closed_at || r.tp2_at || r.tp1_at || r.timestamp) || 0), 0);
const models = [];
for (const r of latest) {
    const id = replayKey(r.timestamp, r.stock, r.contract_type || 'Call', Number(r.premium) * CONTRACT_MULTIPLIER);
    if (map.has(id)) models.push([id,map.get(id)]);
}
console.log(JSON.stringify({
    asOf, digest, stats: {stats, edge: {edge, modeledCount}, count: closed.length, latest: new Date(lastClose).toISOString()},
    ledger: {rows: latest, models, summary: summary && {
        startingEquity: summary.startingEquity, endingEquity: summary.endingEquity}},
    // The homepage simulator's complete ledger, served from our own API
    // so the curve never waits on a third-party client library or a
    // direct browser-to-Supabase path. Same public columns as the
    // ledger view, every closed row, stats riding along.
    history: {rows: rows.map(row => pick(row, columns)), count: rows.length, stats},
    chart: record && {row: pick(candidate, fields), dates: tradingDates(record.start, record.close)}
}));
