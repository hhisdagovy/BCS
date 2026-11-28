// Seed assets/data/daily-predictions.json from the real Sov daily calls.
//
// Sources (real data only, no hand-typed values):
// - predictions: ~/workspace/goals/investment-intuition-scoreboard/predictions-daily.json
//   (written by the sov-daily-prediction cron, weekdays 10:00 AM; calls.sov)
// - thesis: the morning brief payload market_thesis.call for the same date.
//
// The file is dated with the calls' date. On weekends the latest file is
// Friday's; the panel renders the date, so stale calls never pose as today's.
// Run: node scripts/gen-daily-predictions.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const home = os.homedir();
const predPath = path.join(home, 'workspace/goals/investment-intuition-scoreboard/predictions-daily.json');
const briefDir = path.join(home, 'workspace/goals/make-money-through-bcs-or-other-ventures-to-get-out-of-debt/hidden_files/brief_payloads');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outPath = path.join(root, 'assets/data/daily-predictions.json');

const pred = JSON.parse(fs.readFileSync(predPath, 'utf8'));
const calls = pred.calls;
const date = calls.date;
const sov = calls.sov;
if (sov.length !== 20) throw new Error('expected 20 Sov calls, got ' + sov.length);

const brief = JSON.parse(fs.readFileSync(path.join(briefDir, date + '-morning.json'), 'utf8'));
const thesis = brief.market_thesis.call;
if (!thesis || typeof thesis !== 'string') throw new Error('no market_thesis.call for ' + date);

const predictions = sov.map(function (c) {
    if (c.direction !== 'bullish' && c.direction !== 'bearish') throw new Error('bad direction: ' + c.symbol);
    if (!(c.confidence >= 1 && c.confidence <= 9)) throw new Error('bad confidence: ' + c.symbol);
    return {
        symbol: c.symbol,
        direction: c.direction === 'bullish' ? 'BULL' : 'BEAR',
        score: c.confidence,
        horizon: '1D',
        reasoning: c.confidence_reasoning,
    };
});

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ date: date, thesis: thesis, predictions: predictions }, null, 2) + '\n');

const bulls = predictions.filter(function (p) { return p.direction === 'BULL'; }).length;
console.log('wrote ' + outPath + ': date=' + date + ' thesis=' + thesis.length + ' chars predictions=' + predictions.length + ' (' + bulls + ' BULL / ' + (predictions.length - bulls) + ' BEAR)');
