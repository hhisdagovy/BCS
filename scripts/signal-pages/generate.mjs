#!/usr/bin/env node
/* Signal page generator: one shell, one content file per symbol.
 *
 *   node scripts/signal-pages/fetch-status.mjs   # refresh data/status.json from production
 *   node scripts/signal-pages/generate.mjs       # validate, then write pages/signals/<slug>.html
 *   node scripts/signal-pages/generate.mjs --check
 *     Regenerate in memory and fail on any drift from the committed HTML.
 *   node scripts/signal-pages/generate.mjs --allow-stale-status
 *     Briefing regen only: refresh the recent-briefing rows from the
 *     committed status snapshot even when that snapshot is old. The
 *     snapshot is already what the committed pages carry, so refusing
 *     here would not freshen status, it would only block the briefing
 *     deploy on drift this run exists to clear.
 *   node scripts/signal-pages/generate.mjs --record=counts --record-data=<file> --out-dir=<dir>
 *     Decision preview only. Record numbers never write to committed paths.
 *
 * The contract lives in SCHEMA.md beside this file. The short version:
 * Rank owns symbol copy, this script owns status and every number, the
 * shell below owns what describes Blue Chip Signals rather than a symbol.
 * It fails closed. Invalid copy, missing status, or stale status means
 * nothing gets written.
 *
 * There is deliberately no verdict anywhere in this file's data path.
 * fetch-status.mjs strips production data to mode-only before it lands
 * on disk, so an internal assessment can't reach a public page by
 * accident. Record numbers stay off until they're explicitly approved.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KNOWN_TICKERS, validateAll } from './validate.mjs';
import { loadShadowSnapshot } from './shadow-trades.mjs';
import { applyStatusOverrides, loadStatusOverrides } from './status.mjs';
export { applyStatusOverrides, loadStatusOverrides };
import { injectPlaceholders } from '../nav-footer-fallback.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
export const STATUS_MAX_AGE_DAYS = 7;
export const RECORD_PERCENT_THRESHOLD = 20;
const DEMO_URL = 'https://calendly.com/bluechipsignals/30min';

/* Signal assets carry a hash of their own bytes. On December 18th, 2026
 * a phone paired a stale QQQ page with the new plaque script and showed
 * a ledger error on a shadow page, because the preview server sent no
 * cache headers and nothing in the URLs changed when the files did. A
 * content hash makes the pairing mechanical: new HTML names exactly the
 * CSS and JS it was generated beside, and an unchanged file keeps its
 * cache. The trailing-slash mirror rewriter preserves the query. Nav and
 * footer stay unhashed, matching every other page on the site. */
const assetVersions = new Map();
export function assetVersion(rel) {
    if (!assetVersions.has(rel)) {
        assetVersions.set(rel, createHash('sha256')
            .update(readFileSync(join(repoRoot, rel))).digest('hex').slice(0, 10));
    }
    return assetVersions.get(rel);
}
const versioned = (base, rel) => `${base}${rel}?v=${assetVersion(rel)}`;

export const esc = (s) => String(s)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/* ---------- data ---------- */

export function loadStatus(path = join(here, 'data', 'status.json')) {
    if (!existsSync(path)) {
        throw new Error(`no status data at ${path}. Run node scripts/signal-pages/fetch-status.mjs first. Refusing to guess channel status.`);
    }
    const data = JSON.parse(readFileSync(path, 'utf8'));
    if (!data.generatedAtEt || !data.modeByTicker) throw new Error('status data is malformed: expected generatedAtEt and modeByTicker');
    return data;
}

export function assertFreshStatus(data, now = new Date()) {
    // "2026-12-18 16:35 ET" -> a date we can compare. ET offset doesn't
    // matter at a seven-day threshold.
    const m = String(data.generatedAtEt).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) throw new Error(`status timestamp "${data.generatedAtEt}" doesn't parse, refusing to trust it`);
    const then = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    const ageDays = (now.getTime() - then) / 86400000;
    if (ageDays > STATUS_MAX_AGE_DAYS || ageDays < -1) {
        throw new Error(`status data is ${ageDays.toFixed(1)} days old (${data.generatedAtEt}). Run fetch-status.mjs. Nothing written.`);
    }
}

/* Briefings that genuinely discuss a symbol carry a bias card for it.
   The ticker chip row doesn't count, since every issue carries the same
   six chips. Reads the committed static pages, so this works offline. */
export function findBriefings(ticker, { dir = join(repoRoot, 'briefings'), limit = 3 } = {}) {
    if (!existsSync(dir)) return [];
    const out = [];
    for (const slug of readdirSync(dir).sort()) {
        const file = join(dir, slug, 'index.html');
        if (!existsSync(file)) continue;
        const html = readFileSync(file, 'utf8');
        if (!html.includes(`bd-bias-ticker">${ticker}</div>`)) continue;
        const date = html.match(/"datePublished":"([^"]+)"/)?.[1];
        const rawTitle = html.match(/<title>([^<]+)<\/title>/)?.[1];
        if (!date || !rawTitle) continue;
        out.push({
            slug,
            date: date.slice(0, 10),
            title: rawTitle.replace(/\s*-\s*The Briefing Desk\s*-\s*Blue Chip Signals\s*$/, '').trim(),
        });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date) || b.slug.localeCompare(a.slug)).slice(0, limit);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
export function ordinalDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const suffix = d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd'
        : d % 10 === 3 && d !== 13 ? 'rd' : 'th';
    return `${MONTHS[m - 1]} ${d}${suffix}, ${y}`;
}

/* ---------- shell ---------- */

/* The shell is the homepage and pricing with a channel page added, not a
 * third design. Two elements came from outside that language and earned
 * their place: the serif hero typography and the engraved ticker. The
 * surfaces live in assets/css/signal-page.css, which names where each one
 * came from. Cut from the earlier shell on purpose: the drivers marquee
 * and every chip row. Nothing shows a drawing of proof either. The plaque loads
 * the channel's latest closed trade for real, loss included, or it says
 * plainly that there isn't one yet. */

const header = (label, title) => `            <div class="sg-head">
                <span>${esc(label)}</span>
                <h2>${esc(title)}</h2>
            </div>`;

/* The centerpiece, settled after several rounds: the ticker engraved
 * black on black, readable only by the rim light on its shoulders and
 * its floor, with the latest closed trade's recorded premium line cut
 * through the letters as light. The trade's facts sit under the
 * engraving as a plaque in the same pool of light, so the two read as
 * one object rather than a picture with a receipt under it. No company
 * logo stands above the letters. A blue infinity mark fights an
 * engraving, and the engraving is the mark now; the content files still
 * carry logo and badgeLabel for other surfaces, and the hero simply
 * doesn't show them.
 *
 * The data loads in the browser by signal-latest-trade.mjs, so the trade
 * updates itself when a new one closes, and the module owns the honesty
 * rules: newest closed trade only, losses shown as losses, no point the
 * ledger didn't record. Old prototype links from those rounds land
 * here and get ignored, because nothing reads the parameter anymore. */
function heroStage(c, mode = 'live', shadow = null) {
    const live = mode === 'live';
    const word = esc(c.ticker);
    return `
            <div class="sg-stage" data-latest-trade data-symbol="${esc(c.ticker)}" data-channel-mode="${mode === 'live' ? 'live' : 'shadow'}">
                <div class="sg-engraving" style="--letters:${c.ticker.length}">
                    <div class="sg-engraving-scene" data-light-scene>
                        <span class="sg-engraving-word sg-word-metal" aria-hidden="true">${word}</span>
                        <span class="sg-engraving-word sg-word-grain" aria-hidden="true">${word}</span>
                        <span class="sg-engraving-word sg-word-edge" aria-hidden="true">${word}</span>
                        <span class="sg-engraving-word sg-word-bounce" aria-hidden="true">${word}</span>
                    </div>
                </div>
                <div class="sg-plaque" data-plaque aria-live="polite">
                    <span class="sg-plaque-rule"></span>
                    <p class="sg-plaque-kicker">${live ? 'Latest closed trade' : 'Latest shadow trade'}</p>
                    <p class="sg-plaque-waiting">${live ? 'Reading the ledger.' : 'Reading the shadow record.'}</p>
                    <span class="sg-plaque-shimmer" aria-hidden="true"><i></i><i></i><i></i></span>
                </div>${!live && shadow ? `
                <script type="application/json" data-shadow-trade>${JSON.stringify(shadow).replaceAll('<', '\\u003c')}</script>` : ''}
            </div>`;
}

/* The engraving is the display moment, so the heading above it stays
 * small: the ticker as visually hidden text, so the H1 reads
 * "META Options Trading Engine" to search engines and screen readers,
 * and the topic in pricing's tracked serif capitals. The visible line
 * says Engine because that's what the page is about; the title, meta
 * description, and schema keep "signals," because that's the word
 * people actually search for. The line follows, then the stage, then
 * the one action.
 *
 * There's no live badge. A frosted pill announcing the obvious sat
 * badly above an engraving, and a live page doesn't need to prove
 * itself with furniture. Shadow is the case that still has to speak,
 * since a channel that isn't for sale must never read as one that is,
 * so shadow alone carries a quiet line of type where the pill was. */
/* Pricing's top floral, reused whole. The pr-hero-floral class is what
 * global.css hangs its gold vine light on, so carrying both classes means
 * this page gets the exact lighting pricing and the homepage already run,
 * not a copy of it that can drift. signal-page.css owns only the geometry
 * and how deep into the dark the bloom sits here. */
export function heroFloral(base = '../../') {
    return `            <div class="sg-hero-floral pr-hero-floral" aria-hidden="true"><img src="${base}assets/images/ornaments/wrapped-flower-2-h.webp" alt="" width="1400" height="427" decoding="async"></div>`;
}

function hero(c, mode, shadow = null) {
    const live = mode === 'live';
    const cta = live ? 'Book a demo' : 'Talk through the live engines';
    return `        <section class="sg-hero">
${heroFloral()}
${live ? '' : '            <p class="sg-shadow-note">Shadow engine, not for sale</p>\n'}            <h1 class="sg-ticker"><span class="sg-sr">${esc(c.ticker)}</span><span class="sg-topic">Options Trading Engine</span></h1>
            <p class="sg-line">${esc(c.hero.line)}</p>${heroStage(c, mode, shadow)}
            <a href="${DEMO_URL}" target="_blank" rel="noopener" class="sg-cta">${cta}</a>
        </section>`;
}

/* The description waits until after the proof and the ask, then it
 * opens the reading half of the page. It used to float as one centered
 * paragraph on flat black, which made it feel like a caption for the
 * button above it. Now it's a prologue on the same left axis every
 * section below uses: the copy's own first sentence set large in
 * serif, the rest quieter beside it, and the company reference dropped
 * to a footnote. The split happens at a sentence boundary and keeps
 * every word, so Rank's copy still reads exactly as written. */
export function splitLead(text) {
    const sentences = [];
    let rest = text.trim();
    while (rest) {
        const m = rest.match(/^.*?[.!?](?=\s+[A-Z0-9"']|$)/s);
        if (!m) { sentences.push(rest); break; }
        sentences.push(m[0]);
        rest = rest.slice(m[0].length).trim();
    }
    // A short opener ("Meta gaps hard.") shouldn't stand alone at
    // display size, and an abbreviation shouldn't end the lead early.
    let lead = sentences.shift() || '';
    while (lead.length < 60 && sentences.length > 1) lead += ' ' + sentences.shift();
    return { lead, body: sentences.join(' ') };
}

/* One opening, not a stack of matching blocks. The prologue used to
 * sit in a two-column grid with a small paragraph floating beside a
 * poster heading, and a shadow page then repeated the whole pattern
 * under a second heading that said the same thing again. Now the
 * label holds a margin column and everything readable shares one
 * measure beside it: lead, body, footnote, then the status as a
 * plain note in the same flow. The shell prints no shadow heading,
 * because the lead already says it and the paragraph carries the
 * facts. */
function openRow(label, inner, cls = '') {
    return `                <div class="sg-open-row${cls}">
                    <p class="sg-open-label"><span>${esc(label)}</span></p>
                    <div class="sg-open-text">
${inner}
                    </div>
                </div>`;
}

function intro(c, mode = 'live', notes = []) {
    const { lead, body } = splitLead(c.hero.description);
    const rows = [openRow('The engine', `                        <p class="sg-intro-lead">${esc(lead)}</p>
${body ? `                        <p class="sg-intro-body">${esc(body)}</p>\n` : ''}                        <p class="sg-source">Company reference: <a href="${esc(c.hero.source.url)}" target="_blank" rel="noopener">${esc(c.hero.source.label)}</a>.</p>`)];
    for (const n of notes) {
        rows.push(openRow(n.label, `                        <p class="sg-note-body">${esc(n.body)}</p>`, ' sg-open-note'));
    }
    return `            <section class="sg-intro sp-reveal">
${rows.join('\n')}
            </section>`;
}

/* A module that stands on its own (same-day expiry, earnings) keeps
 * its title, since nothing above it has said the thing already. It
 * still uses the opening's margin column, so the page has one
 * editorial grid rather than a new layout per section. */
function moduleSection(mod, label) {
    return `        <section class="sg-section sg-module sp-reveal">
${openRow(label, `                        <h2>${esc(mod.title)}</h2>
                        <p class="sg-note-body">${esc(mod.body)}</p>`)}
        </section>`;
}

function contractSection(c, mode = 'live') {
    const rows = [['Contract', c.contract.shape], ['Entries', c.contract.entryDays],
        ['Moneyness', c.contract.moneyness], ['Force close', c.contract.forceClose]];
    const close = c.contract.holding === 'same-day'
        ? 'and the position closes the same session.'
        : 'and the force-close rule that ends the trade if nothing else does.';
    const live = mode === 'live';
    const strip = live
        ? `<i class="fab fa-telegram" aria-hidden="true"></i><span>Alerts arrive in Telegram and the member dashboard. Every one names the direction, the contract, the recorded entry premium, a stop set before entry, three targets fixed in advance, ${close}</span>`
        : `<i class="fas fa-bell-slash" aria-hidden="true"></i><span>This engine sends no alerts. There's no Telegram channel and no dashboard feed for it, because it isn't for sale. It records what a live engine would send: the direction, the contract, the recorded entry premium, a stop set before entry, three targets fixed in advance, ${close} That's what lets the shadow record get judged on the same terms as a live one.</span>`;
    return `        <section class="sg-section sp-reveal">
${header('The contract', live ? `How the ${c.ticker} engine trades` : `How the ${c.ticker} engine runs in shadow`)}
            <dl class="sg-facts">
${rows.map(([k, v]) => `                <div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('\n')}
            </dl>
            <p class="sg-alert">${strip}</p>
        </section>`;
}

function driversSection(c) {
    return `        <section class="sg-section sp-reveal">
${header('Why this name', `What moves ${c.name}`)}
            <div class="sg-drivers">
${c.drivers.map((d) => `                <div class="sg-driver"><h3>${esc(d.title)}</h3><p>${esc(d.body)}</p></div>`).join('\n')}
            </div>
        </section>`;
}

/* Setups stand in the page's own material now. Each one gets its numeral
   engraved the way the hero ticker is, a dim pool of light to stand in,
   and its contract and risk set as inscription notes under a fading
   hairline. Nothing is boxed, because a border would put back the edge
   the light lost at the top of the page. Count is data, not layout: one
   setup gets no numeral and no lonely grid cell, and a setup that hasn't
   fired live yet wears exactly the same light as the rest, since the copy
   already says so plainly and the design doesn't need to apologize.
   Each setup reveals on its own, so a four-setup section doesn't fade in
   as one tall slab. */
function setupsSection(c, mode = 'live') {
    const numbered = c.setups.length > 1;
    const setups = c.setups.map((s, i) => `            <div class="sp-setup sp-reveal${numbered ? '' : ' is-single'}">
${numbered ? `                <span class="sg-numeral" aria-hidden="true" data-n="${i + 1}">${i + 1}</span>\n` : ''}                <div class="sg-setup-text">
                    <h3>${numbered ? `<span class="sg-sr">${i + 1}. </span>` : ''}${esc(s.name)}</h3>
                    <p>${esc(s.body)}</p>
                    <dl class="sg-inscription">
                        <div class="sg-note-contract"><dt>Contract</dt><dd>${esc(s.contract)}</dd></div>
                        <div class="sg-note-risk"><dt>Risk</dt><dd>${esc(s.risk)}</dd></div>
                    </dl>
                </div>
            </div>`).join('\n');
    return `        <section class="sg-section sg-setups">
${header('Setups', mode === 'live' ? `What the engine trades on ${c.name}` : `What the engine trades in shadow on ${c.name}`)}
            <p class="sg-lead">${esc(c.setupsIntro)}</p>
${setups}
            <div class="sg-nons sp-reveal">
                <h3>What it doesn't trade</h3>
                <p>${esc(c.nonSetups)}</p>
            </div>
        </section>`;
}

function fitSection(c, sizing, mode = 'live') {
    let sizingHtml = '';
    if (sizing && sizing.n >= 3) {
        // Range with window and sample, never a bare average. CRM's
        // outlier is exactly why.
        sizingHtml = `
                    <p>The latest public ledger snapshot holds ${sizing.n} recorded premiums for this engine, from ${ordinalDate(sizing.from)} to ${ordinalDate(sizing.to)}, and those contracts ran from $${Math.round(sizing.low).toLocaleString('en-US')} to $${Math.round(sizing.high).toLocaleString('en-US')} each. That's a small, recent sample, so read it as the size of the conversation rather than a settled average. The next contract can cost more.</p>`;
    }
    return `        <section class="sg-section sp-reveal">
${header('Fit', mode === 'live' ? `Who the ${c.ticker} engine suits` : `Who a live ${c.ticker} engine would suit`)}
            <div class="sg-fit">
                <div>
                    <h3>${mode === 'live' ? 'What it asks of you' : 'What it would ask of you'}</h3>
                    <p>${esc(c.fit.attention)}</p>${sizingHtml}
                </div>
                <div>
                    <h3>Who should skip it</h3>
                    <p>${esc(c.fit.skip)}</p>
                </div>
            </div>
        </section>`;
}

/* Counts-only record, for the approval decision. Percentages and the
   last-20 exist only at 20 or more resolved trades, and the generator
   gates on the count itself rather than trusting upstream fields. */
export function recordSection(c, record) {
    if (!record || !Number.isFinite(record.n)) throw new Error(`${c.ticker}: record preview needs a resolved count`);
    const mature = record.n >= RECORD_PERCENT_THRESHOLD;
    const cells = [['Resolved trades', String(record.n)],
        ['Window', `${ordinalDate(record.from)} to ${ordinalDate(record.to)}`]];
    if (mature && Number.isFinite(record.tp1Rate)) cells.push(['Hit first target', `${(record.tp1Rate * 100).toFixed(1)}%`]);
    if (mature && Number.isFinite(record.last20Wins)) cells.push(['Last 20', `${record.last20Wins} of 20 hit the first target`]);
    const note = mature
        ? 'Every resolved live trade counts here, losers included, from the same ledger as the full track record.'
        : 'The public record is still building. Under 20 resolved trades, a percentage would dress up a small sample as proof, so this page shows the count and the window and stops there.';
    return `        <section class="sg-section sp-record sp-reveal">
${header('The record', `${c.ticker}, resolved trades`)}
            <div class="sg-sheet">
                <dl class="sp-record-strip">
${cells.map(([k, v]) => `                    <div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('\n')}
                </dl>
                <p>${note} Data through ${esc(record.timestamp)}. Read <a href="../../about/due-diligence">how we count</a> and the <a href="../../track-record">full track record</a>.</p>
            </div>
        </section>`;
}

function briefingsSection(c, briefings) {
    if (!briefings.length) return '';
    return `        <section class="sg-section sp-reveal">
${header('From the Briefing Desk', `Recent briefings on ${c.name}`)}
            <div class="sg-rows sg-briefings">
${briefings.map((b) => `                <div><time datetime="${b.date}">${ordinalDate(b.date)}</time><a href="../../briefings/${esc(b.slug)}/">${esc(b.title)}</a></div>`).join('\n')}
            </div>
        </section>`;
}

function relatedSection(c, pageExists) {
    const rows = c.related.map((r) => {
        if (r.kind === 'guide') {
            const href = '../' + r.ref.replace(/^pages\//, '').replace(/\.html$/, '');
            return `                <div><a href="${esc(href)}">${esc(r.label)}</a><p>${esc(r.reason)}</p></div>`;
        }
        const slug = `${r.ref.toLowerCase()}-signal`;
        // A known channel whose page doesn't exist yet gets a name, not a
        // broken link. The link appears on its own when the page lands.
        const title = pageExists(slug)
            ? `<a href="${slug}">${esc(r.ref)} options signals</a>`
            : `<strong>${esc(r.ref)}</strong>`;
        return `                <div>${title}<p>${esc(r.reason)}</p></div>`;
    }).join('\n');
    return `        <section class="sg-section sp-reveal">
${header('Next steps', 'Worth reading beside this page')}
            <div class="sg-rows sg-related">
${rows}
            </div>
        </section>`;
}

function faqSection(c, mode = 'live') {
    const ld = {
        '@context': 'https://schema.org', '@type': 'FAQPage',
        mainEntity: c.faq.map((f) => ({
            '@type': 'Question', name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
    };
    return `        <section class="sg-section sg-faq sp-reveal">
${header('Questions', mode === 'live' ? `${c.ticker} signals, answered` : `${c.ticker} in shadow, answered`)}
            <div>
${c.faq.map((f) => `                <details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n')}
            </div>
        </section>
        <script type="application/ld+json">${JSON.stringify(ld)}</script>`;
}

/* The page ends with pricing's moonlit demo band, then the notes, then
 * the footer. The band carries a headline, the channel's one punch line,
 * and one white pill. That's the whole close. The flower belongs to the
 * hero and to the footer, and a third copy here only made the ending
 * feel decorated instead of decided.
 *
 * Everything that explains the trade lives in the notes, because the
 * plaque at the top should hold the trade and nothing else. The trade
 * rows arrive at runtime from signal-latest-trade.mjs, since only the
 * browser knows which line it actually drew and whether the ledger
 * recorded a plan. Risk stays in the HTML, so the disclosure exists
 * even when the ledger doesn't answer. Pricing's legal box folded in
 * here too: educational ideas, substantial risk, and the two links say
 * the same thing the risk row says, and the page doesn't need a bordered
 * box above the band repeating it.
 *
 * Shadow pages swap the punch line for the shell's honest sentence. A
 * line celebrating a channel nobody can buy reads as a tease, and the
 * button has to point at what a demo can actually show. */
function closing(c, mode) {
    const live = mode === 'live';
    const title = live ? `See a ${esc(c.ticker)} signal <em>in action.</em>` : 'See the live engines <em>in action.</em>';
    const text = live ? c.close.punchline
        : `This engine stays in shadow until its record earns a live spot. A demo covers the engines that are live today.`;
    const cta = live ? 'Book a free demo' : 'Talk through the live engines';
    return `        <section class="sg-close">
            <h2>${title}</h2>
            <p>${esc(text)}</p>
            <a href="${DEMO_URL}" target="_blank" rel="noopener" class="sg-cta">${cta}</a>
        </section>

        <section class="sg-notes" aria-label="Notes on this page">
            <div class="sg-notes-inner">
                <p class="sg-notes-label"><span>Notes</span></p>
                <h2>Reading the trade</h2>
                <dl class="sg-notes-list" data-notes-list>
                    <div data-notes-risk>
                        <dt>Risk</dt>
                        <dd>Past performance doesn't predict future results, and options can lose their full value. Signals are educational market ideas, not personalized investment advice, and options trading involves substantial risk, including possible total loss. Review our <a href="../../disclaimer">Risk Disclaimer</a> and <a href="../../terms">Terms</a>.</dd>
                    </div>
                </dl>
            </div>
        </section>`;
}

export function renderPage(c, { mode, briefings = [], sizing = null, record = null, shadow = null, pageExists = () => false } = {}) {
    // One trade source per page, enforced rather than remembered. A live
    // page with a shadow snapshot in hand is a wiring bug, and the quiet
    // version of that bug is a shadow trade standing as a live result.
    if (mode === 'live' && shadow) throw new Error(`${c.ticker}: live pages read the public ledger, so a shadow snapshot trade can't ride along`);
    if (shadow && shadow.trade?.symbol !== c.ticker) throw new Error(`${c.ticker}: shadow snapshot trade belongs to ${shadow.trade?.symbol}`);
    const canonical = `https://bcs.ad/pages/signals/${c.slug}`;
    const title = `${c.ticker} Options Trading Signals | Blue Chip Signals`;
    const ld = {
        '@context': 'https://schema.org', '@type': 'WebPage',
        '@id': `${canonical}#webpage`, url: canonical,
        name: `${c.ticker} Options Trading Signals`,
        description: c.seo.schemaDescription,
        about: { '@type': c.about.type, name: c.about.name, tickerSymbol: c.about.tickerSymbol, url: c.about.url },
        publisher: { '@id': 'https://bcs.ad/#organization' },
        isPartOf: { '@id': 'https://bcs.ad/#website' },
    };
    const m = c.modules || {};
    const body = [
        intro(c, mode, [
            m.shadow ? { label: 'Shadow status', body: m.shadow.body } : null,
            m.identityNote ? { label: 'Which company', body: m.identityNote.body } : null,
        ].filter(Boolean)),
        contractSection(c, mode),
        m.zeroDte ? moduleSection(m.zeroDte, 'Same-day expiry') : '',
        driversSection(c),
        setupsSection(c, mode),
        m.earnings ? moduleSection(m.earnings, 'Earnings and events') : '',
        fitSection(c, sizing, mode),
        record ? recordSection(c, record) : '',
        briefingsSection(c, briefings),
        faqSection(c, mode),
        relatedSection(c, pageExists),
    ].filter(Boolean).join('\n\n');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(c.seo.description)}">
    <link rel="canonical" href="${canonical}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(c.seo.description)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:image" content="https://bcs.ad/assets/images/Crest%20logo.png">
    <script type="application/ld+json">
    ${JSON.stringify(ld)}</script>
    <link rel="icon" href="../../assets/images/favicon.ico" sizes="any">
    <link rel="apple-touch-icon" href="../../assets/images/apple-touch-icon.png">
    <link rel="stylesheet" href="../../assets/css/fontawesome-subset.css">
    <link rel="stylesheet" href="${versioned('../../', 'assets/css/signal-page.css')}">
</head>
<body>
    <!-- Generated by scripts/signal-pages/generate.mjs from content/${c.ticker}.json. Edit the content file, not this page. -->
    <div id="nav-placeholder" data-nav-type="public" data-base="../../"></div>
    <script src="../../assets/js/nav-component.js"></script>

    <main>

${hero(c, mode, shadow)}

        <div class="sg-inner">

${body}

        </div>

${closing(c, mode)}

    </main>

    <div id="footer-placeholder" data-footer-type="standard-social" data-base="../../"></div>
    <script src="../../assets/js/footer-component.js"></script>
    <script src="${versioned('../../', 'assets/js/signal-page-reveal.js')}"></script>
    <script type="module" src="${versioned('../../', 'assets/js/signal-latest-trade.mjs')}"></script>
</body>
</html>
`;
    return injectPlaceholders(html).html;
}

/* ---------- the hub ----------
 *
 * Twenty links in a dropdown would be a directory nobody reads, so the
 * nav points here and keeps a handful of direct channels beside the
 * door. The hub speaks the channel pages' language: pricing's flower,
 * the word engraved in the same black metal, then the engines set as
 * inscriptions on flat ink rather than cards in a grid.
 *
 * No company logos, on purpose. Several marks on disk are 16 or 32
 * pixels, and a row of favicons blown up beside engraved type would
 * cheapen both. The ticker in serif is the mark here, exactly the call
 * the channel heroes already made, so every channel stands at the same
 * quality instead of the quality its favicon happened to ship at.
 *
 * Live and shadow never share a list. Shadow sits below its own
 * heading, dimmer, labeled on the section and on every row, because a
 * reader skimming tickers has to be unable to mistake one for the
 * other. Counts come from the same status file the pages use, so the
 * hub can't promise a roster production doesn't run. */
export function renderHub(contents, status) {
    const order = new Map(KNOWN_TICKERS.map((t, i) => [t, i]));
    const sorted = [...contents].sort((a, b) => order.get(a.ticker) - order.get(b.ticker));
    const live = sorted.filter((c) => status.modeByTicker[c.ticker] === 'live');
    const shadow = sorted.filter((c) => status.modeByTicker[c.ticker] !== 'live');
    // Counted from the effective mode, so the hub can't claim demotions
    // the record doesn't support. NVDA is the one documented case today.
    const demoted = shadow.filter((c) => status.modeByTicker[c.ticker] === 'demoted');
    const row = (c, isLive) => `                <a class="sg-hub-row${isLive ? '' : ' is-shadow'}" href="signals/${c.slug}">
                    <span class="sg-hub-ticker">${esc(c.ticker)}</span>
                    <span class="sg-hub-text">
                        <span class="sg-hub-name">${esc(c.name === c.ticker ? c.hero.badgeLabel : c.name)}${isLive ? '' : ' <em>Shadow, not for sale</em>'}</span>
                        <span class="sg-hub-line">${esc(c.hero.line)}</span>
                        <span class="sg-hub-shape">${esc(c.name === c.ticker ? c.contract.shape : c.hero.badgeLabel)}</span>
                    </span>
                    <span class="sg-hub-arrow" aria-hidden="true">&rarr;</span>
                </a>`;
    const canonical = 'https://bcs.ad/pages/signals';
    const title = 'Options Trading Signals by Engine | Blue Chip Signals';
    const description = `${live.length} live options signal engines and ${shadow.length} in shadow, each trading one name with its own setups, stops, and targets.`;
    const ld = {
        '@context': 'https://schema.org', '@type': 'CollectionPage',
        '@id': `${canonical}#webpage`, url: canonical,
        name: 'Options Trading Signals by Engine', description,
        publisher: { '@id': 'https://bcs.ad/#organization' },
        isPartOf: { '@id': 'https://bcs.ad/#website' },
        mainEntity: {
            '@type': 'ItemList',
            itemListElement: live.map((c, i) => ({
                '@type': 'ListItem', position: i + 1,
                url: `https://bcs.ad/pages/signals/${c.slug}`,
                name: `${c.ticker} Options Trading Signals`,
            })),
        },
    };
    const word = 'SIGNALS';
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <link rel="canonical" href="${canonical}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:image" content="https://bcs.ad/assets/images/Crest%20logo.png">
    <script type="application/ld+json">
    ${JSON.stringify(ld)}</script>
    <link rel="icon" href="../assets/images/favicon.ico" sizes="any">
    <link rel="apple-touch-icon" href="../assets/images/apple-touch-icon.png">
    <link rel="stylesheet" href="../assets/css/fontawesome-subset.css">
    <link rel="stylesheet" href="${versioned('../', 'assets/css/signal-page.css')}">
</head>
<body>
    <!-- Generated by scripts/signal-pages/generate.mjs from the channel content files and data/status.json. Edit those, not this page. -->
    <div id="nav-placeholder" data-nav-type="public" data-base="../"></div>
    <script src="../assets/js/nav-component.js"></script>

    <main>

        <section class="sg-hero sg-hub-hero">
${heroFloral('../')}
            <h1 class="sg-ticker"><span class="sg-sr">Options trading signals by engine</span><span class="sg-topic">Options Trading Engines</span></h1>
            <p class="sg-line">${live.length} trading ${live.length === 1 ? 'engine trades' : 'engines trade'} live. ${shadow.length} more ${shadow.length === 1 ? 'trades' : 'trade'} in shadow, earning ${shadow.length === 1 ? 'its' : 'their'} way in or staying out.</p>
            <div class="sg-stage is-quiet sg-hub-stage">
                <div class="sg-engraving" style="--letters:7">
                    <div class="sg-engraving-scene">
                        <span class="sg-engraving-word sg-word-metal" aria-hidden="true">${word}</span>
                        <span class="sg-engraving-word sg-word-grain" aria-hidden="true">${word}</span>
                        <span class="sg-engraving-word sg-word-edge" aria-hidden="true">${word}</span>
                        <span class="sg-engraving-word sg-word-bounce" aria-hidden="true">${word}</span>
                    </div>
                </div>
                <p class="sg-stage-risk">Each engine trades one name, with setups built for that name alone. An engine stays live only while its own record supports it.</p>
            </div>
        </section>

        <div class="sg-inner">

            <section class="sg-section sg-hub-list sp-reveal">
${header('Live engines', 'Trading live today')}
                <p class="sg-lead">These engines send alerts to members, each one with the contract, a stop set before entry, and three targets fixed in advance.</p>
            <div class="sg-hub-rows">
${live.map((c) => row(c, true)).join('\n')}
            </div>
            </section>

            <section class="sg-section sg-hub-list sg-hub-shadow sp-reveal">
${header('In shadow', 'Not for sale')}
                <p class="sg-lead">Shadow engines run on live market data with recorded quotes and no members on the other end, so they send no alerts. Most are names proving themselves.${demoted.length === 1 ? ' One was live and lost the spot.' : demoted.length ? ` ${demoted.length} were live and lost the spot.` : ''} Either way, nobody can buy them, and no date is promised.</p>
            <div class="sg-hub-rows">
${shadow.map((c) => row(c, false)).join('\n')}
            </div>
            </section>

        </div>

        <div class="sg-inner sg-legal-inner">
            <p class="bcs-legal-note">Signals are educational market ideas, not personalized investment advice. Options trading involves substantial risk, including possible total loss. Review our <a href="../disclaimer">Risk Disclaimer</a> and <a href="../terms">Terms</a>.</p>
        </div>

        <section class="sg-close sg-hub-close">
            <h2>See a live engine <em>in action.</em></h2>
            <p>A demo walks the alerts as members receive them, stops and losers included.</p>
            <a href="${DEMO_URL}" target="_blank" rel="noopener" class="sg-cta">Book a free demo</a>
        </section>

    </main>

    <div id="footer-placeholder" data-footer-type="standard-social" data-base="../"></div>
    <script src="../assets/js/footer-component.js"></script>
    <script src="${versioned('../', 'assets/js/signal-page-reveal.js')}"></script>
</body>
</html>
`;
    return injectPlaceholders(html).html;
}


/* ---------- CLI ---------- */

function argValue(args, name) {
    const hit = args.find((a) => a.startsWith(name + '='));
    return hit ? hit.slice(name.length + 1) : null;
}

export function buildAll({ status, recordByTicker = null, sizingByTicker = null, shadowSnapshot = null } = {}) {
    const dir = join(here, 'content');
    const files = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort();
    const contents = files.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
    const errors = validateAll(contents, {
        knownTickers: KNOWN_TICKERS,
        fileExists: (p) => existsSync(join(repoRoot, p)),
        statusByTicker: status.modeByTicker,
    });
    if (errors.length) throw new Error('content failed the contract, nothing written:\n' + errors.map((e) => '  ' + e).join('\n'));
    const generated = new Set(contents.map((c) => c.slug));
    const pageExists = (slug) => generated.has(slug) || existsSync(join(repoRoot, 'pages', 'signals', `${slug}.html`));
    const pages = contents.map((c) => ({
        ticker: c.ticker, slug: c.slug, file: join('signals', `${c.slug}.html`),
        html: renderPage(c, {
            mode: status.modeByTicker[c.ticker],
            briefings: findBriefings(c.ticker),
            sizing: sizingByTicker?.[c.ticker] || null,
            record: recordByTicker?.[c.ticker] || null,
            shadow: status.modeByTicker[c.ticker] !== 'live' && shadowSnapshot?.byTicker?.[c.ticker]
                ? { snapshotAt: shadowSnapshot.snapshotAt, trade: shadowSnapshot.byTicker[c.ticker] } : null,
            pageExists,
        }),
    }));
    // The hub rides the same build, so a status change can never update
    // a channel page and leave the roster behind. A record preview gets
    // it too; the hub carries no record numbers either way.
    pages.push({ ticker: 'HUB', slug: 'signals', file: 'signals.html', html: renderHub(contents, status) });
    return pages;
}

function main() {
    const args = process.argv.slice(2);
    const check = args.includes('--check');
    const recordMode = argValue(args, '--record');
    const outDir = argValue(args, '--out-dir');
    if (recordMode && recordMode !== 'counts') throw new Error(`--record=${recordMode} isn't a thing. Only counts exists, and only for a decision preview.`);
    if (recordMode && !outDir) throw new Error('record numbers need --out-dir. They never write to committed paths without his approval.');
    if (recordMode && check) throw new Error('--check reads committed pages, which carry no record. Drop one flag.');
    const committed = join(repoRoot, 'pages');
    if (outDir && resolve(outDir) === committed && recordMode) throw new Error('that out-dir is the committed path. Pick somewhere else for the record preview.');

    const status = applyStatusOverrides(loadStatus(argValue(args, '--status') || undefined), loadStatusOverrides());
    for (const d of status.discrepancies || []) {
        console.log(`[signal-pages] ${d.ticker}: production says ${d.sourceMode}, pages say ${d.displayMode} (checked ${d.checkedAt}, reason in data/status-overrides.json)`);
    }
    // --check proves drift offline; freshness gates writes, except the
    // briefing regen refreshing recent-briefing rows (see header).
    if (!check && !args.includes('--allow-stale-status')) assertFreshStatus(status);
    const recordFile = argValue(args, '--record-data');
    if (recordMode && !recordFile) throw new Error('--record=counts needs --record-data=<json> computed from the ledger');
    // Sizing defaults to the committed snapshot, so --check offline and
    // a write produce the same page. fetch-sizing.mjs refreshes it.
    const sizingFile = argValue(args, '--sizing-data') || join(here, 'data', 'sizing.json');
    const sizingData = existsSync(sizingFile) ? JSON.parse(readFileSync(sizingFile, 'utf8')) : null;
    // The shadow snapshot validates against the effective mode, so a symbol
    // that went live stops the build instead of keeping a shadow plaque.
    // A missing file isn't fatal. Every shadow plaque has a quiet state, and
    // failing the whole site over an absent snapshot would trade a visible
    // gap for an invisible one.
    const shadowSnapshot = loadShadowSnapshot(argValue(args, '--shadow-data') || undefined,
        { modeByTicker: status.modeByTicker });
    if (!shadowSnapshot) console.error('[signal-pages] no data/shadow-trades.json, shadow plaques will show the quiet state');
    else {
        const ageDays = (Date.now() - Date.parse(`${shadowSnapshot.snapshotAt}T12:00:00Z`)) / 86400000;
        const missing = Object.entries(status.modeByTicker)
            .filter(([t, m]) => m !== 'live' && !shadowSnapshot.byTicker[t]).map(([t]) => t);
        console.log(`[signal-pages] shadow snapshot ${shadowSnapshot.snapshotAt}, ${Object.keys(shadowSnapshot.byTicker).length} trade(s)${missing.length ? `, none for ${missing.join(', ')}` : ''}`);
        if (ageDays > 10) console.error(`[signal-pages] that snapshot is ${ageDays.toFixed(0)} days old. The plaques print the date, so readers can see it. Refresh it with refresh-shadow-trades.mjs.`);
    }
    const pages = buildAll({
        status,
        recordByTicker: recordMode ? JSON.parse(readFileSync(recordFile, 'utf8')) : null,
        sizingByTicker: sizingData?.byTicker || sizingData || null,
        shadowSnapshot,
    });

    if (check) {
        let drift = 0;
        for (const p of pages) {
            const file = join(committed, p.file);
            if (!existsSync(file)) { console.error(`[signal-pages] MISSING ${p.file}`); drift++; continue; }
            if (readFileSync(file, 'utf8') !== p.html) { console.error(`[signal-pages] DRIFT ${p.file} differs from its content file. Regenerate, don't hand-edit.`); drift++; }
            else console.log(`[signal-pages] OK ${p.slug}`);
        }
        if (drift) process.exit(1);
        return;
    }
    const dest = outDir ? resolve(outDir) : committed;
    for (const p of pages) {
        mkdirSync(join(dest, dirname(p.file)), { recursive: true });
        writeFileSync(join(dest, p.file), p.html);
        console.log(`[signal-pages] wrote ${join(dest, p.file)}`);
    }
    if (!outDir) console.log('[signal-pages] next: node scripts/build-trailing-slash-mirrors.mjs, then node scripts/inject-nav-footer-fallback.mjs --check');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try { main(); } catch (e) { console.error(`[signal-pages] ${e.message}`); process.exit(1); }
}
