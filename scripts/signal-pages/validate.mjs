#!/usr/bin/env node
/*
 * validate.mjs: the content contract for signal pages, enforced.
 *
 * Why this exists: a shared template is fine for layout and data plumbing,
 * but pages whose only real change is the ticker are exactly what Google's
 * December spam update targets. So the template supplies no interchangeable
 * marketing copy. Every symbol brings its own content file under
 * scripts/signal-pages/content/, and this script fails the build when
 * required unique fields are missing, copied from another symbol, or
 * filled with placeholder text. The contract itself lives in SCHEMA.md.
 *
 *   node scripts/signal-pages/validate.mjs
 *     Check every content/*.json file (underscore files are skipped).
 *     Exits nonzero and prints one plain line per problem.
 *
 * The generator imports validateAll() and passes production status by
 * ticker, so the shadow guard runs against real mode data, never a
 * hand-typed guess. Content files carry no status, no record numbers, no
 * sizing numbers, and no briefing links. The generator injects those.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyStatusOverrides, loadStatusOverrides } from './status.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');

export const KNOWN_TICKERS = [
    'SPY', 'TSLA', 'AAPL', 'AMZN', 'META', 'NVDA',
    'MSFT', 'SPCX', 'GOOGL', 'TSM', 'CRM', 'AMD',
    'AVGO', 'BABA', 'COIN', 'JPM', 'NFLX', 'ORCL', 'PLTR', 'QQQ',
];

// Sentence similarity: after stripping ticker, names, and numbers, two
// sentences from different symbols with Jaccard similarity at or above
// this line count as copied copy. 0.8 catches ticker-swap edits while
// leaving honest pages room to share plain vocabulary.
export const DUPLICATE_THRESHOLD = 0.8;

// Lifted from scripts/test-signal-pages.mjs. No sentence on a public page
// may let anyone reconstruct an entry rule.
const SECRETS = [
    'When it triggers', 'soft check', 'hard rule', 'MFI above', 'RSI above',
    'MFI below', 'RSI below', 'MFI is rising', 'RSI is rising', '0.52',
    '0.55', '0.48', '1.03 times', 'ATR', 'close location', '0.8 move',
    '1.0, 1.8', '3.0 move', '$0.50 counts', 'every 10 minutes',
    'every 5 minutes', 'scans run', '3 bars to confirm', '5 bars after',
    'trails 0.25', 'trails 0.20', '3:50 PM', 'strike 1 to 5', '10 minute bar',
    '4 hour chart', 'three targets plus the stop', 'Position management stops',
];

const UNGROUNDED = [
    'Elon Musk Monitor', 'Elon Musk Catalyst',
    'predictable breakout setups our signals capture', 'Production Alerts',
    'Extremely High', 'Force-close Thu 3:45 PM ET', 'Weekly signals',
    'Daily signals', 'multiple high-quality entries every session',
    '$0.01', '0.02 wide',
];

// Public copy never names a data vendor or a pipeline internal
// (precedent: scripts/test-due-diligence.mjs).
const VENDORS = ['Moomoo', 'Yahoo', 'Finnhub', 'Alpaca', 'Supabase', 'quote store', 'stored-quote'];

const FORBIDDEN_PATTERNS = [
    [/\bbots?\b/i, 'the Algo is never a bot'],
    [/\bguarantee[ds]?\b[^.]{0,40}\b(returns?|profits?|income|gains?|wins?)\b/i, 'return guarantee'],
    [/\b(returns?|profits?)\b[^.]{0,30}\bguaranteed\b/i, 'return guarantee'],
    [/\brisk[- ]free\b/i, 'return guarantee'],
    [/\b(can't|cannot|never) lose\b/i, 'return guarantee'],
    [/\bsure thing\b/i, 'return guarantee'],
    [/\bmembers (say|love|trust)\b/i, 'fake proof'],
    [/\btraders trust\b/i, 'fake proof'],
    [/\bjoin (thousands|hundreds)\b/i, 'fake proof'],
    [/\bas seen on\b/i, 'fake proof'],
    [/★|\bfive[- ]star\b/i, 'fake proof'],
    [/\btestimonials?\b/i, 'fake proof'],
    [/\bverdicts?\b/i, 'internal verdicts are not public'],
    [/\b(KEEP LIVE|STAY SHADOW)\b/, 'internal verdict label'],
    [/—/, 'em dash'],
];

const PLACEHOLDER_PATTERNS = [
    /\b(TBD|TODO|FIXME|XXX+|lorem ipsum|placeholder)\b/i,
    /\[[^\]]+\]/,          // bracketed fill, copy carries no brackets
    /\{\{[^}]+\}\}/,
    /<(insert|fill|ticker|symbol|name)\b/i,
    /example\.com/i,
];

// Record numbers belong to the generator, which reads the ledger. A number
// typed into content is stale the day it ships, so these patterns fail.
const RECORD_NUMBER_PATTERNS = [
    /\bwin rate\b/i,
    /\d+(\.\d+)?\s*(%|percent)\b[^.]{0,40}\b(trades?|signals?|resolved|TP[123])\b/i,
    /\b\d+\s+of\s+\d+\s+(resolved\s+|live\s+)?(trades?|signals?)\b/i,
    /\b\d+\s+(resolved|closed)\s+(trades?|signals?)\b/i,
    /\blast\s+20\s+(trades?|signals?)\b/i,
    /\bTP[123]\s+rate\b/i,
    /\bstop rate\b/i,
    /\b(winning|losing)\s+streak\b/i,
    /\bprofit factor\b/i,
    /\$\d[\d,]*(\.\d+)?\s+(average|per (trade|contract|signal))\b/i,
    /\baverage\b[^.]{0,30}\$\d/i,
];

const TOP_KEYS = ['ticker', 'slug', 'name', 'about', 'logo', 'accent', 'glow',
    'seo', 'hero', 'contract', 'drivers', 'setupsIntro', 'setups', 'nonSetups',
    'fit', 'faq', 'related', 'close', 'modules'];
const MODULE_KEYS = ['zeroDte', 'shadow', 'earnings', 'identityNote'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function termRe(term) {
    const left = /^[\w]/.test(term) ? '\\b' : '';
    const right = /[\w]$/.test(term) ? '\\b' : '';
    return new RegExp(`${left}${escapeRe(term)}${right}`, 'i');
}

// Collect every copy string with its field path. Identity, URLs, and
// labels stay out of the copy scans; the forbidden scan reads them too.
function copyStrings(c, { uniqueOnly = false } = {}) {
    const out = [];
    const add = (path, v) => { if (typeof v === 'string') out.push([path, v]); };
    add('seo.description', c.seo?.description);
    add('seo.schemaDescription', c.seo?.schemaDescription);
    add('hero.line', c.hero?.line);
    add('hero.description', c.hero?.description);
    // Contract facts repeat truthfully across weekly channels, so the
    // duplicate scan skips them. Every other scan still reads them.
    if (!uniqueOnly) for (const k of ['shape', 'entryDays', 'moneyness', 'forceClose']) add(`contract.${k}`, c.contract?.[k]);
    (c.drivers || []).forEach((d, i) => { add(`drivers[${i}].title`, d?.title); add(`drivers[${i}].body`, d?.body); });
    add('setupsIntro', c.setupsIntro);
    (c.setups || []).forEach((s, i) => {
        for (const k of uniqueOnly ? ['name', 'body'] : ['name', 'body', 'contract', 'risk']) add(`setups[${i}].${k}`, s?.[k]);
    });
    add('nonSetups', c.nonSetups);
    add('fit.attention', c.fit?.attention);
    add('fit.skip', c.fit?.skip);
    (c.faq || []).forEach((f, i) => {
        // Generic service questions may repeat; the symbol-specific half may not.
        if (uniqueOnly && f?.symbolSpecific !== true) return;
        add(`faq[${i}].q`, f?.q); add(`faq[${i}].a`, f?.a);
    });
    (c.related || []).forEach((r, i) => add(`related[${i}].reason`, r?.reason));
    // The closing line is unique copy like everything else a reader
    // could mistake for another channel's, so every scan reads it.
    add('close.punchline', c.close?.punchline);
    for (const k of MODULE_KEYS) {
        add(`modules.${k}.title`, c.modules?.[k]?.title);
        add(`modules.${k}.body`, c.modules?.[k]?.body);
    }
    return out;
}

function allStrings(v, path = '', out = []) {
    if (typeof v === 'string') out.push([path, v]);
    else if (Array.isArray(v)) v.forEach((x, i) => allStrings(x, `${path}[${i}]`, out));
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) allStrings(x, path ? `${path}.${k}` : k, out);
    return out;
}

function validateOne(c, opts, errors) {
    const who = typeof c?.ticker === 'string' ? c.ticker : (opts.label || 'content');
    const err = (m) => errors.push(`${who}: ${m}`);
    if (!isObj(c)) { err('content file is not a JSON object'); return; }

    for (const k of Object.keys(c)) {
        if (!TOP_KEYS.includes(k)) err(`unknown field "${k}" (status, record, sizing, and briefings come from the generator)`);
    }

    const str = (path, v, { min = 1, max = Infinity } = {}) => {
        if (typeof v !== 'string' || v.trim().length < min) { err(`${path} is required, at least ${min} characters`); return false; }
        if (v.length > max) { err(`${path} is ${v.length} characters, max ${max}`); return false; }
        return true;
    };
    const keys = (path, obj, allowed) => {
        if (!isObj(obj)) { err(`${path} is required`); return false; }
        for (const k of Object.keys(obj)) if (!allowed.includes(k)) err(`unknown field "${path}.${k}"`);
        return true;
    };

    // Identity
    if (typeof c.ticker !== 'string' || !/^[A-Z]{1,6}$/.test(c.ticker)) err('ticker must be 1 to 6 capital letters');
    if (opts.knownTickers && c.ticker && !opts.knownTickers.includes(c.ticker)) err(`ticker ${c.ticker} is not one of the twelve pages`);
    if (c.slug !== (c.ticker || '').toLowerCase() + '-signal') err(`slug must be "${(c.ticker || '').toLowerCase()}-signal"`);
    str('name', c.name, { min: 2, max: 60 });
    if (keys('about', c.about, ['type', 'name', 'tickerSymbol', 'url'])) {
        if (!['Corporation', 'InvestmentFund'].includes(c.about.type)) err('about.type must be Corporation or InvestmentFund');
        str('about.name', c.about.name, { min: 2, max: 80 });
        if (typeof c.about.tickerSymbol !== 'string' || !/^[A-Z]+:[A-Z]{1,6}$/.test(c.about.tickerSymbol)) err('about.tickerSymbol must look like NASDAQ:META');
        if (!/^https:\/\//.test(c.about.url || '')) err('about.url must be an https URL');
    }
    if (keys('logo', c.logo, ['src', 'display'])) {
        if (!/^assets\/logos\/[\w.-]+\.(svg|png)$/.test(c.logo.src || '')) err('logo.src must point into assets/logos/');
        else if (opts.fileExists && !opts.fileExists(c.logo.src)) err(`logo.src ${c.logo.src} does not exist`);
        if (c.logo.display !== undefined && !['standard', 'square', 'wide', 'invert'].includes(c.logo.display)) {
            err('logo.display must be standard, square, wide, or invert');
        }
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(c.accent || '')) err('accent must be a #rrggbb hex color');
    if (!/^rgba\(\d+,\s*\d+,\s*\d+,\s*0?\.\d+\)$/.test(c.glow || '')) err('glow must be an rgba() color');

    // SPCX is SpaceX. It is never an S&P 500 ETF.
    if (c.ticker === 'SPCX') {
        if (!/spacex/i.test(c.name || '') || !/spacex/i.test(c.about?.name || '')) err('SPCX name and about.name must say SpaceX');
        if (c.about?.type !== 'Corporation') err('SPCX about.type must be Corporation');
    }

    // SEO. The shell fixes the title pattern; descriptions carry the difference.
    if (keys('seo', c.seo, ['description', 'schemaDescription'])) {
        str('seo.description', c.seo.description, { min: 90, max: 170 });
        str('seo.schemaDescription', c.seo.schemaDescription, { min: 40, max: 140 });
        if (typeof c.seo.description === 'string' && typeof c.seo.schemaDescription === 'string'
            && c.seo.schemaDescription.length >= c.seo.description.length) {
            err('seo.schemaDescription must be shorter than seo.description');
        }
    }

    if (keys('hero', c.hero, ['badgeLabel', 'line', 'description', 'source'])) {
        str('hero.badgeLabel', c.hero.badgeLabel, { min: 2, max: 40 });
        str('hero.line', c.hero.line, { min: 20, max: 110 });
        str('hero.description', c.hero.description, { min: 120, max: 400 });
        if (keys('hero.source', c.hero.source, ['label', 'url'])) {
            str('hero.source.label', c.hero.source.label, { min: 2, max: 60 });
            if (!/^https:\/\//.test(c.hero.source.url || '')) err('hero.source.url must be an https URL');
        }
    }

    if (keys('contract', c.contract, ['holding', 'shape', 'entryDays', 'moneyness', 'forceClose'])) {
        if (!['same-day', 'overnight'].includes(c.contract.holding)) err('contract.holding must be same-day or overnight');
        for (const k of ['shape', 'entryDays', 'moneyness', 'forceClose']) str(`contract.${k}`, c.contract[k], { min: 8, max: 140 });
    }

    if (!Array.isArray(c.drivers) || c.drivers.length < 3 || c.drivers.length > 5) {
        err('drivers must hold 3 to 5 symbol-specific drivers');
    } else c.drivers.forEach((d, i) => {
        if (keys(`drivers[${i}]`, d, ['title', 'body'])) {
            str(`drivers[${i}].title`, d.title, { min: 3, max: 50 });
            str(`drivers[${i}].body`, d.body, { min: 80, max: 360 });
        }
    });

    str('setupsIntro', c.setupsIntro, { min: 40, max: 240 });
    if (!Array.isArray(c.setups) || c.setups.length < 1 || c.setups.length > 6) {
        err('setups must hold the setups the engine actually trades, 1 to 6');
    } else c.setups.forEach((s, i) => {
        if (keys(`setups[${i}]`, s, ['name', 'body', 'contract', 'risk'])) {
            str(`setups[${i}].name`, s.name, { min: 3, max: 60 });
            str(`setups[${i}].body`, s.body, { min: 160, max: 700 });
            str(`setups[${i}].contract`, s.contract, { min: 10, max: 160 });
            str(`setups[${i}].risk`, s.risk, { min: 10, max: 200 });
        }
    });
    str('nonSetups', c.nonSetups, { min: 60, max: 400 });

    if (keys('fit', c.fit, ['attention', 'skip'])) {
        str('fit.attention', c.fit.attention, { min: 80, max: 400 });
        str('fit.skip', c.fit.skip, { min: 60, max: 400 });
    }

    if (!Array.isArray(c.faq) || c.faq.length < 2 || c.faq.length > 4) {
        err('faq must hold 2 to 4 questions');
    } else {
        c.faq.forEach((f, i) => {
            if (keys(`faq[${i}]`, f, ['q', 'a', 'symbolSpecific'])) {
                str(`faq[${i}].q`, f.q, { min: 12, max: 140 });
                str(`faq[${i}].a`, f.a, { min: 80, max: 600 });
                if (typeof f.symbolSpecific !== 'boolean') err(`faq[${i}].symbolSpecific must be true or false`);
            }
        });
        const specific = c.faq.filter((f) => f?.symbolSpecific === true).length;
        if (specific < 2 || specific * 2 < c.faq.length) err('at least half the FAQ, and at least two questions, must be symbol-specific');
    }

    if (!Array.isArray(c.related) || c.related.length < 2 || c.related.length > 3) {
        err('related must hold 2 or 3 curated links');
    } else c.related.forEach((r, i) => {
        if (!keys(`related[${i}]`, r, ['kind', 'ref', 'label', 'reason'])) return;
        str(`related[${i}].reason`, r.reason, { min: 30, max: 200 });
        if (r.kind === 'ticker') {
            if (r.ref === c.ticker) err(`related[${i}] links the page to itself`);
            else if (opts.knownTickers && !opts.knownTickers.includes(r.ref)) err(`related[${i}].ref ${r.ref} is not a known channel`);
        } else if (r.kind === 'guide') {
            str(`related[${i}].label`, r.label, { min: 3, max: 80 });
            if (!/^pages\/guides\/[\w-]+\.html$/.test(r.ref || '')) err(`related[${i}].ref must be a pages/guides/*.html path`);
            else if (opts.fileExists && !opts.fileExists(r.ref)) err(`related[${i}].ref ${r.ref} does not exist`);
        } else err(`related[${i}].kind must be ticker or guide`);
    });

    // The page ends on one sentence of its own, not a shell paragraph
    // with the ticker swapped in. Required even in shadow: the shadow
    // close swaps in the shell's honest sentence, but a promotion
    // shouldn't need a copy edit before the page can close properly,
    // and the status guard below still reads the line either way.
    if (keys('close', c.close, ['punchline'])) {
        if (str('close.punchline', c.close.punchline, { min: 20, max: 90 })
            && !/^[^.!?]+[.!?]$/.test(c.close.punchline.trim())) {
            err('close.punchline must be one sentence, ending in a single stop');
        }
    }

    if (c.modules !== undefined && keys('modules', c.modules, MODULE_KEYS)) {
        for (const k of MODULE_KEYS) {
            const m = c.modules[k];
            if (m === undefined) continue;
            if (keys(`modules.${k}`, m, ['title', 'body'])) {
                str(`modules.${k}.title`, m.title, { min: 3, max: 70 });
                str(`modules.${k}.body`, m.body, { min: 100, max: 700 });
            }
        }
        if (c.modules.zeroDte && c.contract?.holding !== 'same-day') err('modules.zeroDte only fits a same-day channel');
    }

    // Copy scans.
    for (const [path, v] of allStrings(c)) {
        for (const re of PLACEHOLDER_PATTERNS) if (re.test(v)) { err(`${path} still holds placeholder text`); break; }
        for (const term of [...SECRETS, ...UNGROUNDED, ...VENDORS]) {
            if (termRe(term).test(v)) err(`${path} contains forbidden term "${term}"`);
        }
        for (const [re, why] of FORBIDDEN_PATTERNS) if (re.test(v)) err(`${path} fails a copy rule: ${why}`);
    }
    for (const [path, v] of copyStrings(c)) {
        for (const re of RECORD_NUMBER_PATTERNS) {
            if (re.test(v)) { err(`${path} hand-types a record or sizing number; the generator owns numbers`); break; }
        }
        // "SPCX is not an ETF" is the identity note we want, so only
        // positive ETF claims fail.
        if (c.ticker === 'SPCX' && /(?<!\b(?:not|never|no)\s+(?:an?\s+)?)\b(?:s\s*&\s*p\s*500\s+)?etf\b/i.test(v)
            && !/\b(not|never)\b[^.]{0,30}\betf\b/i.test(v)) {
            err(`${path} describes SPCX as an ETF; SPCX is SpaceX`);
        }
    }
}

// Status guard. Mode comes from production data (live, demoted,
// shadow_only), so a demotion can't leave a page selling a shadow channel.
export function validateStatus(c, mode) {
    const errors = [];
    const who = c?.ticker || 'content';
    if (!['live', 'demoted', 'shadow_only'].includes(mode)) {
        return [`${who}: production mode "${mode}" is missing or unknown, refusing to guess status`];
    }
    if (mode === 'live') {
        if (c.modules?.shadow) errors.push(`${who}: channel is live in production but the content still carries a shadow module`);
        return errors;
    }
    if (!c.modules?.shadow) errors.push(`${who}: channel is ${mode} in production, so modules.shadow is required`);
    // A name under observation doesn't get a demotion story. BABA carried
    // one with no reason, no date, and no closed live row behind it, and
    // the mode now says shadow_only for exactly that reason. The guard is
    // narrow on purpose: it only fires when the sentence names this page's
    // own company, so AVGO and COIN can still point at Nvidia's real
    // demotion, and "no demotion is on record" passes as the honest line.
    if (mode === 'shadow_only') {
        const own = [c.ticker, ...(c.name || '').split(/[\s,.]+/).filter((w) => w.length > 2)]
            .filter(Boolean).map((w) => w.toLowerCase());
        for (const [path, v] of copyStrings(c)) {
            for (const sentence of v.split(/(?<=[.!?])\s+/)) {
                if (!/\bdemot(ed|ion|es)?\b/i.test(sentence)) continue;
                const lower = sentence.toLowerCase();
                if (!own.some((w) => new RegExp(`\\b${escapeRe(w)}\\b`).test(lower))) continue;
                if (/\b(no|not|never|isn't|wasn't|without)\b[^.]{0,40}\bdemot/i.test(sentence)) continue;
                errors.push(`${who}: ${path} gives a shadow-only name a demotion the record doesn't support: "${sentence.trim().slice(0, 90)}"`);
            }
        }
    }
    const claims = [
        /\blive (channel|engine)\b/i, /\b(channel|engine) is live\b/i, /\bnow live\b/i,
        /\b(buy|purchase|subscribe|join|get access|available now|sign up)\b/i,
        /\balerts? (fire|arrive|land) in\b/i, /\bmembers receive\b/i,
    ];
    for (const [path, v] of copyStrings(c)) {
        for (const sentence of v.split(/(?<=[.!?])\s+/)) {
            for (const re of claims) {
                const m = sentence.match(re);
                if (!m) continue;
                // "This is not a live engine you can buy" is the honest
                // sentence we want. Only flag claims with no negation first.
                const before = sentence.slice(0, m.index);
                if (/\b(not|never|no longer|isn't|is not|can't|cannot|don't|doesn't|nothing to)\b/i.test(before)) continue;
                errors.push(`${who}: ${path} presents a ${mode} channel as live or purchasable: "${sentence.trim().slice(0, 90)}"`);
            }
        }
    }
    return errors;
}

function sentences(c) {
    const strip = [c.ticker, c.name, c.about?.name].filter(Boolean)
        .flatMap((s) => [s, ...s.split(/[\s,.]+/).filter((w) => w.length > 2)]);
    const out = [];
    for (const [path, v] of copyStrings(c, { uniqueOnly: true })) {
        for (const raw of v.split(/(?<=[.!?])\s+|\n+/)) {
            let s = raw.toLowerCase();
            for (const w of strip) s = s.replace(new RegExp(`\\b${escapeRe(w.toLowerCase())}\\b`, 'g'), ' ');
            const tokens = s.replace(/[\d$%]/g, ' ').replace(/[^a-z' ]/g, ' ')
                .split(/\s+/).filter((w) => w.length > 1);
            if (tokens.length >= 6) out.push({ path, tokens: new Set(tokens), text: raw.trim() });
        }
    }
    return out;
}

// The core rule from the spec, as code: strip the ticker, the names, and
// the numbers, and no sentence may still match another channel's sentence.
function duplicateErrors(contents) {
    const errors = [];
    const byTicker = contents.filter(isObj).map((c) => [c.ticker, sentences(c)]);
    for (let i = 0; i < byTicker.length; i++) {
        for (let j = i + 1; j < byTicker.length; j++) {
            const [ta, sa] = byTicker[i];
            const [tb, sb] = byTicker[j];
            for (const a of sa) for (const b of sb) {
                const inter = [...a.tokens].filter((t) => b.tokens.has(t)).length;
                const sim = inter / (a.tokens.size + b.tokens.size - inter);
                if (sim >= DUPLICATE_THRESHOLD) {
                    errors.push(`${ta} ${a.path} copies ${tb} ${b.path} (similarity ${sim.toFixed(2)}): "${a.text.slice(0, 90)}"`);
                }
            }
        }
    }
    return errors;
}

export function validateAll(contents, opts = {}) {
    const errors = [];
    const seen = new Set();
    for (const c of contents) {
        validateOne(c, opts, errors);
        if (c?.ticker) {
            if (seen.has(c.ticker)) errors.push(`${c.ticker}: two content files claim this ticker`);
            seen.add(c.ticker);
            if (opts.statusByTicker) errors.push(...validateStatus(c, opts.statusByTicker[c.ticker]));
        }
    }
    errors.push(...duplicateErrors(contents));
    return errors;
}

export function validate(content, opts = {}) {
    return validateAll([content], opts);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const dir = join(here, 'content');
    const files = existsSync(dir)
        ? readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort()
        : [];
    if (!files.length) {
        console.log('[signal-pages] no content files yet, nothing to validate');
        process.exit(0);
    }
    const contents = files.map((f) => {
        try { return JSON.parse(readFileSync(join(dir, f), 'utf8')); }
        catch (e) { console.error(`[signal-pages] ${f}: invalid JSON, ${e.message}`); process.exit(1); }
    });
    // Status rides along whenever the snapshot exists, so running the
    // validator by hand checks the shadow guard too. The chunks that
    // wrote the twenty content files had to run that guard manually,
    // which is exactly the step a tired person skips.
    const statusPath = join(here, 'data', 'status.json');
    // Effective mode, the same one the generator builds with. Reading the
    // raw production value here would let a hand-run validation pass copy
    // the build rejects.
    const statusByTicker = existsSync(statusPath)
        ? applyStatusOverrides(JSON.parse(readFileSync(statusPath, 'utf8')), loadStatusOverrides()).modeByTicker : null;
    if (!statusByTicker) console.error('[signal-pages] no data/status.json, status guard did not run');
    const errors = validateAll(contents, {
        knownTickers: KNOWN_TICKERS,
        fileExists: (p) => existsSync(join(repoRoot, p)),
        statusByTicker,
    });
    if (errors.length) {
        errors.forEach((e) => console.error(`[signal-pages] FAIL ${e}`));
        console.error(`[signal-pages] ${errors.length} problem(s) across ${files.length} content file(s)`);
        process.exit(1);
    }
    console.log(`[signal-pages] ${files.length} content file(s) pass the contract${statusByTicker ? ', status guard included' : ''}`);
}
