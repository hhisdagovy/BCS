// Seed assets/data/daily-predictions.json from the real Sov daily calls.
//
// Sources (real data only, no hand-typed values):
// - predictions: ~/workspace/goals/investment-intuition-scoreboard/predictions-daily.json
//   (written by the sov-daily-prediction cron, weekdays 10:00 AM; calls.sov)
// - thesis: the morning brief payload market_thesis.call for the same date.
// - thesis_grade / thesis_verdict: the post-market payload arc_box.daily.grade
//   for the same date (written by the 4:45 PM brief). Present only after the
//   close, so the panel shows the prediction alone in the morning and the
//   verdict once the day is graded. Absent before the close; never fabricated.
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

// --thesis-only: write today's date + thesis with an empty predictions
// list. Runs right after the morning brief lands (~8:55 AM), before the
// 10 AM Sov calls exist. The overview panel only renders the thesis, so
// it updates in real time; the channel cards show no AI scores until the
// 10 AM run fills the predictions in. Never carries yesterday's calls.
if (process.argv.includes('--thesis-only')) {
    const mornings = fs.readdirSync(briefDir)
        .filter(function (f) { return /-morning\.json$/.test(f); })
        .sort();
    if (!mornings.length) throw new Error('no morning brief payload found');
    const latest = mornings[mornings.length - 1];
    const date = latest.slice(0, 10);
    const brief = JSON.parse(fs.readFileSync(path.join(briefDir, latest), 'utf8'));
    const thesis = brief.market_thesis.call;
    if (!thesis || typeof thesis !== 'string') throw new Error('no market_thesis.call for ' + date);
    var out = { date: date, thesis: thesis, predictions: [] };
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
    console.log('wrote ' + outPath + ': date=' + date + ' thesis=' + thesis.length + ' chars predictions=0 (thesis-only, calls land at 10 AM)');
    process.exit(0);
}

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

// End-of-day grade (Hamza 2026-11-28): the post-market brief grades the
// morning thesis (Confirmed / Broken / Split) in arc_box.daily.grade. When
// the post-market payload exists for this date, carry the grade into the
// file; before the close it does not exist and the fields stay out.
var thesisGrade = null;
var thesisVerdict = null;
try {
    var pm = JSON.parse(fs.readFileSync(path.join(briefDir, date + '-postmarket.json'), 'utf8'));
    var daily = pm && pm.arc_box && pm.arc_box.daily;
    if (daily && typeof daily.grade === 'string' && daily.grade) {
        thesisGrade = daily.grade;
        // The brief arc box stores lowercase verdict words (confirmed /
        // broken / split); older payloads carried a capitalized grade
        // sentence. Accept either case and emit the capitalized verdict
        // the dashboard panel keys off.
        var verdictWord = daily.grade.split('.')[0].trim().toLowerCase();
        if (verdictWord === 'confirmed') thesisVerdict = 'Confirmed';
        else if (verdictWord === 'broken') thesisVerdict = 'Broken';
        else if (verdictWord === 'split') thesisVerdict = 'Split';
    }
} catch (e) { /* no post-market grade yet; the panel shows the prediction alone */ }

var out = { date: date, thesis: thesis };
if (thesisGrade) out.thesis_grade = thesisGrade;
if (thesisVerdict) out.thesis_verdict = thesisVerdict;
out.predictions = predictions;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');

const bulls = predictions.filter(function (p) { return p.direction === 'BULL'; }).length;
console.log('wrote ' + outPath + ': date=' + date + ' thesis=' + thesis.length + ' chars predictions=' + predictions.length + ' (' + bulls + ' BULL / ' + (predictions.length - bulls) + ' BEAR)' + (thesisVerdict ? ' verdict=' + thesisVerdict : ' (no grade yet)'));
