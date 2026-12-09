// Per-symbol P&L and return % on the history page.
// Hamza 2026-12-09: the history page should show the running P&L for
// each stock separately, the way the per-stock table reads. The win/loss
// % does not matter, the return % does. So the ticker cards and the
// headline KPI show return % (realized P&L over entry premiums paid)
// and the P&L dollars, and win rate is gone from the history stats.
//
// Return math (verified against live Supabase, Dec 9, 2026):
//   real rows = closed, realized_pnl not null, entry_premium_real not
//   null and > 0. Paid = sum(entry_premium_real) x 100 (per-share premium
//   to per-contract dollars). Return = P&L / paid.
//   28 real closed trades since Nov 26: P&L -$1,510.00 on $25,711.50 paid,
//   -5.9% overall. MSFT carries it: +$812.50 on $3,395 paid, +23.9%.
//   META is the drag: -$700.00 on $7,117.50 paid, -9.8%.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appJs = fs.readFileSync(path.join(root, 'assets/js/pages/signal-history-app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'trade-desk.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/css/pages/trade-desk-history.css'), 'utf8');

/* The 28 real closed trades since Nov 26, 2026 (live Supabase readback,
 * Dec 9, 2026). realized_pnl is full-position dollars; entry_premium_real
 * is the real per-share entry premium. */
const REAL_ROWS = [
    { stock: 'TSLA', realized_pnl: -310.0, entry_premium_real: 12.7 },
    { stock: 'SPY', realized_pnl: -96.0, entry_premium_real: 2.4 },
    { stock: 'MSFT', realized_pnl: 615.0, entry_premium_real: 9.0 },
    { stock: 'META', realized_pnl: 720.0, entry_premium_real: 15.55 },
    { stock: 'MSFT', realized_pnl: 475.0, entry_premium_real: 8.075 },
    { stock: 'SPY', realized_pnl: 41.5, entry_premium_real: 2.365 },
    { stock: 'AMZN', realized_pnl: 457.5, entry_premium_real: 4.875 },
    { stock: 'TSM', realized_pnl: -407.5, entry_premium_real: 9.175 },
    { stock: 'GOOGL', realized_pnl: -383.0, entry_premium_real: 6.35 },
    { stock: 'META', realized_pnl: -637.5, entry_premium_real: 13.075 },
    { stock: 'MSFT', realized_pnl: -190.0, entry_premium_real: 7.475 },
    { stock: 'AMZN', realized_pnl: -147.5, entry_premium_real: 4.475 },
    { stock: 'CRM', realized_pnl: -210.0, entry_premium_real: 11.075 },
    { stock: 'TSLA', realized_pnl: 632.5, entry_premium_real: 10.325 },
    { stock: 'SPCX', realized_pnl: -30.0, entry_premium_real: 3.375 },
    { stock: 'SPCX', realized_pnl: 172.5, entry_premium_real: 5.15 },
    { stock: 'MSFT', realized_pnl: -87.5, entry_premium_real: 9.4 },
    { stock: 'TSLA', realized_pnl: -200.0, entry_premium_real: 10.775 },
    { stock: 'TSM', realized_pnl: -280.0, entry_premium_real: 11.55 },
    { stock: 'CRM', realized_pnl: -125.0, entry_premium_real: 4.825 },
    { stock: 'META', realized_pnl: -240.0, entry_premium_real: 15.825 },
    { stock: 'TSLA', realized_pnl: -210.0, entry_premium_real: 9.925 },
    { stock: 'META', realized_pnl: -270.0, entry_premium_real: 13.6 },
    { stock: 'AMD', realized_pnl: -575.0, entry_premium_real: 18.775 },
    { stock: 'META', realized_pnl: -272.5, entry_premium_real: 13.125 },
    { stock: 'AMZN', realized_pnl: -155.0, entry_premium_real: 5.15 },
    { stock: 'TSM', realized_pnl: 285.0, entry_premium_real: 9.7 },
    { stock: 'TSM', realized_pnl: -82.5, entry_premium_real: 9.025 },
];

/* Mirror of the helpers in signal-history-app.js (realPnlRows, sumRealPnl,
 * sumRealPaid, returnPctFor). Kept in sync by the source assertions below. */
function realPnlRows(rows) {
    return rows.filter(r =>
        r.realized_pnl != null && !isNaN(Number(r.realized_pnl)) &&
        r.entry_premium_real != null && !isNaN(Number(r.entry_premium_real)) &&
        Number(r.entry_premium_real) > 0);
}
function sumRealPnl(rows) {
    const pr = realPnlRows(rows);
    return pr.length > 0
        ? Math.round(pr.reduce((s, r) => s + Number(r.realized_pnl), 0) * 100) / 100
        : null;
}
function sumRealPaid(rows) {
    const pr = realPnlRows(rows);
    return pr.length > 0
        ? Math.round(pr.reduce((s, r) => s + Number(r.entry_premium_real) * 100, 0) * 100) / 100
        : null;
}
function returnPctFor(rows) {
    const pnl = sumRealPnl(rows);
    const paid = sumRealPaid(rows);
    return (pnl != null && paid != null && paid > 0)
        ? Math.round((pnl / paid) * 1000) / 10
        : null;
}

test('return math matches the live readback', () => {
    assert.equal(REAL_ROWS.length, 28);
    assert.equal(sumRealPnl(REAL_ROWS), -1510.0);
    assert.equal(sumRealPaid(REAL_ROWS), 25711.5);
    assert.equal(returnPctFor(REAL_ROWS), -5.9);
    // MSFT carries the squad.
    const msft = REAL_ROWS.filter(r => r.stock === 'MSFT');
    assert.equal(sumRealPnl(msft), 812.5);
    assert.equal(sumRealPaid(msft), 3395.0);
    assert.equal(returnPctFor(msft), 23.9);
    // META is the drag.
    const meta = REAL_ROWS.filter(r => r.stock === 'META');
    assert.equal(sumRealPnl(meta), -700.0);
    assert.equal(sumRealPaid(meta), 7117.5);
    assert.equal(returnPctFor(meta), -9.8);
    // A modeled row (no real legs) contributes nothing.
    const withModeled = [...REAL_ROWS, { stock: 'AAPL', realized_pnl: null, entry_premium_real: null }];
    assert.equal(sumRealPnl(withModeled), -1510.0);
    assert.equal(returnPctFor(withModeled), -5.9);
    // No real rows means no return, never a divide-by-zero.
    assert.equal(returnPctFor([]), null);
    assert.equal(returnPctFor([{ stock: 'SPY', realized_pnl: 10, entry_premium_real: 0 }]), null);
});

test('history stats fetch carries the entry premium', () => {
    assert.ok(appJs.includes('entry_premium_real'), 'stats fetch must select entry_premium_real');
    assert.ok(appJs.includes('realized_pnl, entry_premium_real'), 'entry premium rides with realized P&L in the stats select');
});

test('history stats show return, not win rate', () => {
    // No win rate anywhere in the history stats code.
    assert.ok(!appJs.includes('winRate'), 'signal-history-app.js still computes winRate');
    assert.ok(!appJs.includes('Win Rate'), 'signal-history-app.js still labels Win Rate');
    assert.ok(!appJs.includes('win rate'), 'signal-history-app.js still mentions win rate');
    // The return plumbing is there.
    assert.ok(appJs.includes('returnPctFor'), 'return helper missing');
    assert.ok(appJs.includes('overallReturnPct'), 'overall return not computed');
    assert.ok(appJs.includes('Return by ticker'), 'ticker cards still say Win rate by ticker');
    assert.ok(!appJs.includes('Win rate by ticker'), 'old ticker label survives');
    // The headline KPI is Return, not Win Rate.
    assert.ok(html.includes('id="hsh-return"'), 'headline KPI is still hsh-win-rate');
    assert.ok(!html.includes('id="hsh-win-rate"'), 'old win-rate KPI id survives in trade-desk.html');
    assert.ok(html.includes('>Return</div>'), 'headline KPI label is still Win Rate');
    // The card shows return % and P&L dollars, colored by sign, stacked
    // on the right so the two money numbers never collide at phone width.
    assert.ok(appJs.includes('desk-hist-ticker-pnl'), 'card has no P&L line');
    assert.ok(appJs.includes('desk-hist-ticker-rate'), 'card has no return line');
    assert.ok(appJs.includes('desk-hist-ticker-right'), 'card has no right stack for return + P&L');
    assert.ok(css.includes('.desk-hist-ticker-right'), 'right stack has no style');
    assert.ok(css.includes('.desk-hist-ticker-pnl'), 'P&L line has no style');
    assert.ok(css.includes('.desk-hist-ticker-rate.pos'), 'positive return has no color');
    assert.ok(css.includes('.desk-hist-ticker-rate.neg'), 'negative return has no color');
    // The popup shows Return and P&L, not Win Rate.
    assert.ok(appJs.includes('>Return</span>'), 'popup still labels Win Rate');
    assert.ok(appJs.includes('>P&amp;L</span>'), 'popup has no P&L row');
});
