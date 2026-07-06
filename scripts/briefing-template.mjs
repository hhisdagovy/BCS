#!/usr/bin/env node
/*
 * briefing-template.mjs — deterministic scaffold for the daily BCS briefings.
 *
 * The scheduled briefing sessions (Haiku) must never type a price. This script
 * computes every number from Polygon + the BCS signals DB and prints a
 * fill-in-the-blanks markdown template. The model only writes narrative into
 * [WRITE: ...] slots and pastes real source links.
 *
 * Usage (from repo root, .env present):
 *   node scripts/briefing-template.mjs --edition=pre    # morning, pre-open
 *   node scripts/briefing-template.mjs --edition=post   # after the close
 *
 * Exit codes: 0 ok · 1 config error · 2 market data not ready (post edition
 * before today's bar has rolled — retry in a few minutes).
 */

import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TICKERS = ['AAPL', 'AMZN', 'META', 'NVDA', 'SPY', 'TSLA', 'QQQ'];
const BCS_NAMES = ['AAPL', 'AMZN', 'META', 'NVDA', 'SPY', 'TSLA'];

const edition = (process.argv.find(a => a.startsWith('--edition=')) || '').split('=')[1];
if (edition !== 'pre' && edition !== 'post') {
    console.error('Usage: node scripts/briefing-template.mjs --edition=pre|post');
    process.exit(1);
}

async function loadEnv() {
    const env = {};
    const raw = await readFile(join(repoRoot, '.env'), 'utf8');
    for (const line of raw.split('\n')) {
        const i = line.indexOf('=');
        if (i > 0 && !line.startsWith('#')) env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    return env;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url) {
    const res = await fetch(url);
    return res.json();
}

/* Latest completed daily bar per ticker via /prev (alternate keys, spaced for rate limits) */
async function fetchLatestBars(keys) {
    const bars = {};
    for (let i = 0; i < TICKERS.length; i++) {
        const key = keys[i % keys.length];
        const d = await getJson(`https://api.polygon.io/v2/aggs/ticker/${TICKERS[i]}/prev?apiKey=${key}`);
        const r = d && d.results && d.results[0];
        if (!r) { console.error(`Polygon /prev failed for ${TICKERS[i]}: ${(d && d.error) || d.status}`); process.exit(2); }
        bars[TICKERS[i]] = {
            date: new Date(r.t).toISOString().slice(0, 10),
            open: r.o, high: r.h, low: r.l, close: r.c
        };
        if (i < TICKERS.length - 1) await sleep(6500);
    }
    return bars;
}

/* Prior trading session closes in ONE request via grouped-daily, walking back over holidays */
async function fetchPriorCloses(latestDate, key) {
    const d = new Date(latestDate + 'T12:00:00Z');
    for (let back = 1; back <= 5; back++) {
        d.setUTCDate(d.getUTCDate() - 1);
        const ds = d.toISOString().slice(0, 10);
        const g = await getJson(`https://api.polygon.io/v2/aggs/grouped/locale/us/market/stocks/${ds}?apiKey=${key}`);
        if (g && (g.status === 'OK' || g.status === 'DELAYED') && g.results && g.results.length) {
            const closes = {};
            for (const r of g.results) if (TICKERS.includes(r.T)) closes[r.T] = r.c;
            if (Object.keys(closes).length === TICKERS.length) return { date: ds, closes };
        }
        await sleep(6500);
    }
    console.error('Could not resolve the prior trading session.'); process.exit(2);
}

/*
 * Same-day OHLC fallback for the post edition. The Polygon keys are on the
 * end-of-day tier: /prev only rolls to today's bar overnight, so at ~4:45 PM
 * ET it still serves yesterday. Twelve Data's free /quote DOES carry today's
 * official close right after the bell. Trust gates, per ticker:
 *   1. Twelve Data's quote must be dated today (ET) with the market closed.
 *   2. Its previous_close must match Polygon's latest completed bar (±$0.02)
 *      — proves the quote is coherent with the Polygon series.
 *   3. Finnhub's independent quote must agree on the close (±0.1% of price,
 *      floor $0.05 — cross-vendor consolidated prints commonly differ by
 *      several cents even when both are correct).
 * Any failed gate returns null and the caller exits 2 (retry later; Polygon
 * eventually rolls overnight and the original path takes over).
 */
async function fetchTodayBarsFallback(env, polygonBars, todayEt) {
    if (!env.TWELVE_DATA_API || !env.FINNHUB_API) return null;
    const bars = {};
    for (const t of TICKERS) {
        const q = await getJson(`https://api.twelvedata.com/quote?symbol=${t}&apikey=${env.TWELVE_DATA_API}`);
        if (!q || q.status === 'error' || q.datetime !== todayEt || q.is_market_open) {
            console.error(`Twelve Data quote not usable for ${t}: ${(q && (q.message || q.datetime)) || 'no data'}`);
            return null;
        }
        const close = Number(q.close), prevClose = Number(q.previous_close);
        if (Math.abs(prevClose - polygonBars[t].close) > 0.02) {
            console.error(`${t}: Twelve Data previous_close ${prevClose} disagrees with Polygon ${polygonBars[t].close}`);
            return null;
        }
        const f = await getJson(`https://finnhub.io/api/v1/quote?symbol=${t}&token=${env.FINNHUB_API}`);
        const tolerance = Math.max(0.05, close * 0.001);
        if (!f || !f.c || Math.abs(f.c - close) > tolerance) {
            console.error(`${t}: Finnhub close ${f && f.c} disagrees with Twelve Data ${close} (tolerance ${tolerance.toFixed(3)})`);
            return null;
        }
        bars[t] = { date: todayEt, open: Number(q.open), high: Number(q.high), low: Number(q.low), close };
        await sleep(1500);
    }
    return bars;
}

async function fetchBtc(key) {
    const d = await getJson(`https://api.polygon.io/v2/aggs/ticker/X:BTCUSD/prev?apiKey=${key}`);
    const r = d && d.results && d.results[0];
    return r ? { close: r.c, high: r.h, low: r.l } : null;
}

/* Today's Algo signals from the BCS DB (post edition) */
async function fetchSignals(env) {
    const today = new Date().toISOString().slice(0, 10);
    const url = `${env.SUPABASE_URL}/rest/v1/bcs_signals`
        + `?select=stock,contract_type,signal_title,status,price,strike,tp1_at,tp2_at,exit_reason,exit_price,created_at`
        + `&created_at=gte.${today}T00:00:00-04:00&order=created_at.asc`;
    const res = await fetch(url, {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
    });
    return res.ok ? res.json() : [];
}

const money = n => '$' + Number(n).toFixed(2);
const pct = (now, prev) => { const p = (now / prev - 1) * 100; return (p >= 0 ? '+' : '') + p.toFixed(2) + '%'; };
const et = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';

function tickerLine(t, bar, prevClose) {
    return `${t} closed ${bar.date} at ${money(bar.close)} (${pct(bar.close, prevClose)}), session range ${money(bar.low)}-${money(bar.high)}`;
}

function signalLine(s) {
    const entry = `${et(s.created_at)} — ${s.stock} ${s.contract_type} "${s.signal_title || 'Momentum'}" entered at ${money(s.price)} (strike ${money(s.strike)})`;
    if (s.status !== 'Closed') {
        const hits = [s.tp1_at && 'TP1 hit', s.tp2_at && 'TP2 hit'].filter(Boolean).join(', ');
        return `${entry} — still OPEN${hits ? ' (' + hits + ')' : ''}`;
    }
    return `${entry} — ${s.exit_reason || 'closed'}${s.exit_price ? ' at ' + money(s.exit_price) : ''}`;
}

function buildTemplate({ edition, bars, prior, btc, signals }) {
    const spy = bars.SPY, qqq = bars.QQQ;
    const sessionWord = edition === 'post' ? 'today' : `in the last session (${spy.date})`;
    const L = [];

    L.push('════════ GROUND TRUTH (every number below is real — copy, never retype) ════════');
    for (const t of TICKERS) L.push('  ' + tickerLine(t, bars[t], prior.closes[t]));
    if (btc) L.push(`  BTC (UTC daily) closed near $${Math.round(btc.close).toLocaleString('en-US')}`);
    L.push(`  Prior session for %-math: ${prior.date}`);
    if (signals) {
        L.push('');
        L.push('  ALGO SIGNALS TODAY (from bcs_signals — restate faithfully, never invent):');
        L.push(signals.length ? signals.map(s => '  - ' + signalLine(s)).join('\n') : '  - none fired today');
    }
    L.push('═══════════════════════════════════════════════════════════════════════════════');
    L.push('');
    L.push('Rules: fill every [WRITE: ...] slot from sourced news (max 48h old). Never alter');
    L.push('a pre-filled number. If a slot cannot be sourced, delete the sentence — do not');
    L.push('improvise. SPY/QQQ are ETFs in dollars; the S&P 500 and Nasdaq are indices, named');
    L.push('in % terms only. VIX gets a number only with a same-day attributed source.');
    L.push('');
    L.push('──────── TEMPLATE START (raw_text begins below this line) ────────');
    L.push('');
    if (edition === 'post') {
        L.push('**The Close**');
        L.push('');
        L.push(`SPY closed ${sessionWord} at ${money(spy.close)}, ${pct(spy.close, prior.closes.SPY)}, with a session range of ${money(spy.low)}-${money(spy.high)}. The Nasdaq-100 ETF QQQ went ${pct(qqq.close, prior.closes.QQQ)} to ${money(qqq.close)}. [WRITE: 2-3 sentences on what drove the tape, breadth, and rotation, from today's sourced session coverage.]`);
        L.push('');
        L.push('**How Our Alerts Translated**');
        L.push('');
        L.push('[WRITE: 3-5 sentences narrating the ALGO SIGNALS lines above — which setups worked, which stopped, and what the tape was doing at those moments. Use only the entry/exit values printed above.]');
        L.push('');
        L.push('**Individual Names**');
        L.push('');
        for (const t of ['META', 'NVDA', 'AAPL', 'AMZN', 'TSLA']) {
            L.push(`${t} closed at ${money(bars[t].close)}, ${pct(bars[t].close, prior.closes[t])}. [WRITE: the one driver that mattered for ${t} today, sourced.]`);
        }
        L.push('');
        L.push('**After-Hours & Catalysts**');
        L.push('');
        L.push('[WRITE: 2-3 sentences — post-close earnings/guidance reactions and the next scheduled catalyst, sourced.]');
        L.push('');
        L.push('**Volatility & Setup Into Tomorrow**');
        L.push('');
        L.push(`[WRITE: VIX read (number only if same-day sourced and attributed) and what defines tomorrow's bias. Anchor levels to SPY ${money(spy.low)}-${money(spy.high)} from today's real range.]`);
    } else {
        L.push('**Tape & Breadth**');
        L.push('');
        L.push(`SPY enters the session at ${money(spy.close)} after a ${pct(spy.close, prior.closes.SPY)} move ${sessionWord}, with QQQ at ${money(qqq.close)} (${pct(qqq.close, prior.closes.QQQ)}). [WRITE: 2 sentences on tone and breadth from this morning's sourced coverage. Pre-market moves qualitative, or labeled "pre-market, as of H:MM ET per <outlet>".]`);
        L.push('');
        L.push('**AI Capex & The Big Story**');
        L.push('');
        L.push('[WRITE: 3-4 sentences on the dominant narrative (AI capex, Fed, earnings), each fact from a sourced article no older than 48h.]');
        L.push('');
        L.push('**Individual Names**');
        L.push('');
        for (const t of ['AAPL', 'AMZN', 'META', 'NVDA', 'TSLA']) {
            L.push(`${t} closed ${bars[t].date} at ${money(bars[t].close)} (${pct(bars[t].close, prior.closes[t])}). [WRITE: the single driver that matters for ${t} now, sourced.]`);
        }
        L.push('');
        L.push('**Macro & Rates**');
        L.push('');
        L.push('[WRITE: 3-4 sentences — Fed stance, inflation, yields, geopolitics. Numbers only from sourced articles or official releases.]');
        L.push('');
        L.push('**Crypto & Cross-Asset**');
        L.push('');
        L.push(`Bitcoin's last UTC daily close was near $${btc ? Math.round(btc.close).toLocaleString('en-US') : '[unavailable]'}. [WRITE: 1-2 sentences on flows/correlation, sourced.]`);
        L.push('');
        L.push('**Per-Ticker Bias**');
        L.push('');
        for (const t of BCS_NAMES) {
            L.push(`- ${t}: [WRITE: lean]. [WRITE: one-line rationale anchored to the real range ${money(bars[t].low)}-${money(bars[t].high)} or close ${money(bars[t].close)}.]`);
        }
        L.push('');
        L.push('**Catalyst Radar**');
        L.push('');
        L.push('- [WRITE: 2-4 bullets — scheduled data, Fed speakers, earnings dates for the six names. Verify each date against a source; no weekend release dates.]');
        L.push('');
        L.push('**Volatility & Options**');
        L.push('');
        L.push('[WRITE: 1-2 sentences — volatility regime and which names carry rich premium. A VIX number only with a same-day attributed source; otherwise qualitative.]');
        L.push('');
        L.push('**BCS Trade Setup**');
        L.push('');
        L.push(`[WRITE: 2-3 sentences on the momentum regime and the 3-5 day catalyst. Thesis levels must come from the real ranges above, e.g. SPY ${money(spy.low)} / ${money(spy.high)}.]`);
    }

    L.push('');
    L.push('**Sources & Context:**');
    L.push('- [WRITE: one line per source actually pulled this session: Publisher (Mon DD) — takeaway — URL. All within 48h except a dated, load-bearing exception.]');
    L.push('');
    L.push('──────── TEMPLATE END ────────');
    return L.join('\n');
}

const env = await loadEnv();
const keys = [env.POLYGON_API_KEY, env.POLYGON_API_KEY_2].filter(Boolean);
if (!keys.length) { console.error('POLYGON_API_KEY missing from .env'); process.exit(1); }

let bars = await fetchLatestBars(keys);
let prior = null;

/* Post edition must be built on TODAY's completed bar */
if (edition === 'post') {
    const todayEt = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    if (bars.SPY.date !== todayEt) {
        const fallback = await fetchTodayBarsFallback(env, bars, todayEt);
        if (!fallback) {
            console.error(`Market data not ready: latest bar is ${bars.SPY.date}, today is ${todayEt}. Retry in a few minutes.`);
            process.exit(2);
        }
        /* Polygon's latest completed bars ARE the prior session for %-math */
        prior = { date: bars.SPY.date, closes: Object.fromEntries(TICKERS.map(t => [t, bars[t].close])) };
        bars = fallback;
        console.error('Note: today\'s OHLC from Twelve Data (cross-checked vs Finnhub); prior closes from Polygon.');
    }
}

if (!prior) prior = await fetchPriorCloses(bars.SPY.date, keys[keys.length - 1]);
const btc = await fetchBtc(keys[0]);
const signals = edition === 'post' ? await fetchSignals(env) : null;

console.log(buildTemplate({ edition, bars, prior, btc, signals }));
