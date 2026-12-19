/* Generator shell tests. Fixtures are synthetic, so no real symbol copy
 * lives here and a copy edit can't break a shell guarantee. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPage, recordSection, assertFreshStatus, ordinalDate, splitLead } from './generate.mjs';

const setup = (n) => ({ name: `Setup ${n}`, body: `Body ${n} ` + 'x'.repeat(170), contract: 'Weekly Friday expiry.', risk: 'A stop rides with every entry.' });
const base = (over = {}) => ({
    ticker: 'ZZZZ', slug: 'zzzz-signal', name: 'Zed',
    about: { type: 'Corporation', name: 'Zed Inc.', tickerSymbol: 'NASDAQ:ZZZZ', url: 'https://zed.test/' },
    logo: { src: 'assets/logos/META.svg' }, accent: '#123456', glow: 'rgba(1, 2, 3, 0.18)',
    seo: { description: 'd'.repeat(100), schemaDescription: 's'.repeat(60) },
    hero: { badgeLabel: 'Badge', line: 'A line about Zed alone.', description: 'x'.repeat(140), source: { label: 'Zed IR', url: 'https://zed.test/ir' } },
    contract: { holding: 'overnight', shape: 'Weekly Friday expiry.', entryDays: 'Monday through Wednesday.', moneyness: 'In the money.', forceClose: 'Thursday at 3:30 PM ET.' },
    drivers: [1,2,3].map((n) => ({ title: `Driver ${n}`, body: 'y'.repeat(90) })),
    setupsIntro: 'i'.repeat(60), setups: [setup(1)], nonSetups: 'n'.repeat(80),
    fit: { attention: 'a'.repeat(90), skip: 'k'.repeat(70) },
    faq: [{ q: 'Why Zed at all?', a: 'Because & <reasons> "quoted". ' + 'q'.repeat(60), symbolSpecific: true },
          { q: 'When does it close?', a: 'Thursday. ' + 'q'.repeat(70), symbolSpecific: true }],
    related: [{ kind: 'ticker', ref: 'SPY', reason: 'r'.repeat(40) }, { kind: 'ticker', ref: 'CRM', reason: 'r'.repeat(40) }],
    close: { punchline: 'Zed rewards the traders who wait for it.' },
    ...over,
});
const live = { mode: 'live', pageExists: (s) => s === 'spy-signal' };

test('one setup reads intentional, four get numbers', () => {
    const one = renderPage(base(), live);
    assert.equal((one.match(/class="sp-setup[ "]/g) || []).length, 1);
    assert.ok(one.includes('<h3>Setup 1</h3>'));
    assert.ok(!one.includes('sg-numeral'));
    const four = renderPage(base({ setups: [1,2,3,4].map(setup) }), live);
    assert.equal((four.match(/class="sp-setup[ "]/g) || []).length, 4);
    // The numeral is engraved display type, so the heading carries the
    // number for screen readers and the engraving stays out of their way.
    assert.ok(four.includes('<h3><span class="sg-sr">4. </span>Setup 4</h3>'));
    assert.ok(four.includes('<span class="sg-numeral" aria-hidden="true" data-n="4">4</span>'));
    for (const dt of four.matchAll(/<dt>([^<]+)<\/dt>/g)) assert.ok(['Contract','Risk','Entries','Moneyness','Force close'].includes(dt[1]));
});

test('record is off by default, and no internal assessment exists', () => {
    const html = renderPage(base(), live);
    assert.ok(!html.includes('sp-record'));
    assert.ok(!/verdict|KEEP LIVE|STAY SHADOW|resolved trades/i.test(html));
});

test('counts gate at 20, on the count itself', () => {
    const small = recordSection(base(), { n: 8, from: '2026-12-01', to: '2026-12-16', timestamp: 'x', tp1Rate: 0.625, last20Wins: 5 });
    assert.ok(small.includes('still building') && small.includes('>8<'));
    assert.ok(!small.includes('%') && !small.includes('Last 20'));
    const mature = recordSection(base(), { n: 86, from: '2026-03-24', to: '2026-12-16', timestamp: 'x', tp1Rate: 0.535, last20Wins: 5 });
    assert.ok(mature.includes('53.5%') && mature.includes('5 of 20'));
});

test('briefings hide at zero and link real dates otherwise', () => {
    assert.ok(!renderPage(base(), live).includes('Briefing Desk'));
    const html = renderPage(base(), { ...live, briefings: [{ slug: 'bcs-x', date: '2026-12-18', title: 'A real title' }] });
    assert.ok(html.includes('December 18th, 2026') && html.includes('../../briefings/bcs-x/'));
});

test('a shadow page cannot read as live or for sale', () => {
    const c = base({ modules: { shadow: { title: 'In shadow', body: 'z'.repeat(120) } } });
    const html = renderPage(c, { mode: 'demoted' });
    // Shadow speaks in quiet type, not a badge, and it speaks before
    // the engraving gets to be beautiful.
    assert.ok(html.includes('<p class="sg-shadow-note">Shadow engine, not for sale</p>'));
    assert.ok(html.indexOf('sg-shadow-note') < html.indexOf('sg-engraving-scene'));
    // The status is a note inside the opening, not a second monument.
    // The shell drops the content title, because the lead already said
    // it, and the paragraph with its label carries every fact.
    assert.ok(html.includes('<span>Shadow status</span>'));
    assert.ok(html.includes('z'.repeat(120)));
    assert.ok(!html.includes('>In shadow<'));
    assert.ok(html.indexOf('Shadow status') < html.indexOf('sg-setups'));
    assert.ok(!html.includes('Live channel'));
    assert.ok(!html.includes('sg-pill'));
    // A live page carries no status furniture at all. Removing the pill
    // must not quietly become a new badge with a different name.
    const liveHtml = renderPage(base(), live);
    assert.ok(!liveHtml.includes('sg-pill') && !liveHtml.includes('sg-shadow-note'));
    assert.ok(!/Live channel|Shadow channel|Shadow engine/.test(liveHtml));
    const main = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
    assert.ok(!/Get ZZZZ Signals|pricing|\bjoin\b/i.test(main)); // nav/footer carry site links; the page body must not sell it
});

test('FAQ schema matches visible exactly, one H1, escaping holds', () => {
    const html = renderPage(base(), live);
    assert.equal((html.match(/<h1/g) || []).length, 1);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema\.org","@type":"FAQPage".*?)<\/script>/)[1]);
    assert.equal(ld.mainEntity[0].acceptedAnswer.text, base().faq[0].a);
    assert.ok(html.includes('Because &amp; &lt;reasons&gt;'));
    assert.equal((html.match(/<details>/g) || []).length, ld.mainEntity.length);
});

test('related tickers link only pages that exist', () => {
    const html = renderPage(base(), live);
    assert.ok(html.includes('href="spy-signal"'));
    assert.ok(!html.includes('href="crm-signal"'));
    assert.ok(html.includes('<strong>CRM</strong>'));
});

test('sizing hides under three and shows a range, never an average', () => {
    assert.ok(!renderPage(base(), { ...live, sizing: { n: 2, low: 100, high: 900, from: '2026-12-01', to: '2026-12-16' } }).includes('recorded premiums for this channel'));
    const html = renderPage(base(), { ...live, sizing: { n: 5, low: 100, high: 1108, from: '2026-11-30', to: '2026-12-16' } });
    assert.ok(html.includes('$100 to $1,108') && html.includes('holds 5 recorded premiums') && html.includes('small, recent sample'));
});

test('stale status stops a write', () => {
    assert.throws(() => assertFreshStatus({ generatedAtEt: '2026-12-03 16:35 ET' }, new Date('2026-12-18T22:00:00Z')), /days old/);
    assertFreshStatus({ generatedAtEt: '2026-12-18 16:35 ET' }, new Date('2026-12-18T22:00:00Z'));
    assert.equal(ordinalDate('2026-11-30'), 'November 30th, 2026');
});

test('the engraving holds the hero, the ticker stays in the H1, and the plaque carries the latest trade', () => {
    const html = renderPage(base({ logo: { src: 'assets/logos/MSFT.svg', display: 'square' } }), live);
    const h1 = html.match(/<h1 class="sg-ticker">(.*?)<\/h1>/s)[1];
    assert.ok(h1.includes('<span class="sg-sr">ZZZZ</span>'));
    // The visible line says Engine. The title and schema keep Signals,
    // because that's what people search for, and this pins both halves
    // of that call so a tidy-up can't flatten them into one word.
    assert.ok(h1.includes('<span class="sg-topic">Options Trading Engine</span>'));
    assert.ok(html.includes('<title>ZZZZ Options Trading Signals | Blue Chip Signals</title>'));
    assert.ok(html.includes('"name":"ZZZZ Options Trading Signals"'));
    // No company logo stands above the letters. A blue infinity mark
    // fights an engraving, and the engraving is the mark now, so the
    // content's logo, badge, accent, and glow don't reach the page.
    assert.ok(!html.includes('assets/logos/MSFT.svg'));
    assert.ok(!html.includes('sg-hero-logo') && !html.includes('sg-subtitle'));
    assert.ok(!html.includes('--signal-accent') && !html.includes('--signal-glow'));
    assert.ok(html.includes('data-latest-trade data-symbol="ZZZZ"'));
    assert.ok(html.includes("Past performance doesn't predict future results"));
    assert.ok(html.includes('assets/js/signal-latest-trade.mjs'));
    assert.ok(!/win rate/i.test(html));
});

test('the close is the pricing band, then the notes, then the footer', () => {
    const html = renderPage(base(), live);
    const close = html.indexOf('<section class="sg-close">');
    const notes = html.indexOf('<section class="sg-notes"');
    const footer = html.indexOf('<div id="footer-placeholder"');
    assert.ok(close > -1 && notes > close && footer > notes, 'band, notes, footer, in that order');
    // Pricing's legal box folded into the risk row. A bordered box above
    // the band would say the same thing twice on one page.
    assert.ok(!html.includes('bcs-legal-note'));
    const band = html.slice(close, html.indexOf('</section>', close));
    assert.ok(band.includes('Zed rewards the traders who wait for it.'));
    assert.ok(band.includes('Book a free demo'));
    assert.ok(!band.includes('<img'), 'no flower in the band');
    assert.equal((band.match(/<p>/g) || []).length, 1, 'one line of copy, nothing else');
    // Risk stays in the HTML, so the disclosure exists even when the
    // ledger doesn't answer and no trade rows ever arrive.
    const notesHtml = html.slice(notes, footer);
    for (const needed of ["Past performance doesn't predict future results",
        'options can lose their full value', 'educational market ideas',
        'not personalized investment advice', 'substantial risk',
        'href="../../disclaimer"', 'href="../../terms"', 'data-notes-risk']) {
        assert.ok(notesHtml.includes(needed), needed);
    }
    assert.equal((html.match(/Past performance doesn't predict/g) || []).length, 1, 'said once');
    // The plaque's old footnotes don't ride in the static page at all.
    // The runtime owns them, because only it knows which trade and line
    // the page actually shows.
    assert.ok(!html.includes('sg-stage-risk'));
    // The hero carries pricing's flower, and only the hero. The close
    // above stays flower-free, and the footer keeps its own.
    const main = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
    assert.equal((main.match(/wrapped-flower-2-h/g) || []).length, 1);
    assert.ok(main.indexOf('wrapped-flower-2-h') < main.indexOf('sg-engraving-scene'));
    // pr-hero-floral is the class global.css hangs the gold vine light on.
    // Carrying it is what keeps this page's lighting from drifting away
    // from pricing's, so the test pins the reuse, not just the picture.
    assert.ok(main.includes('class="sg-hero-floral pr-hero-floral"'));
});

test('a shadow close swaps the punch line for the honest sentence', () => {
    const c = base({ modules: { shadow: { title: 'In shadow', body: 'z'.repeat(120) } } });
    const html = renderPage(c, { mode: 'demoted' });
    assert.ok(!html.includes('Zed rewards the traders who wait for it.'));
    assert.ok(html.includes('stays in shadow until its record earns a live spot'));
    assert.ok(html.includes('Talk through the live engines'));
});

test('one engraving, one plaque, and no prototype left behind', () => {
    const meta = renderPage(base({ ticker: 'META', slug: 'meta-signal' }), live);
    assert.ok(meta.includes('data-latest-trade data-symbol="META"'));
    assert.ok(meta.includes('Reading the ledger.'));
    assert.ok(meta.includes('data-notes-list'), 'the notes wait at the foot of the page for the trade rows');
    assert.equal((meta.match(/data-plaque/g) || []).length, 1, 'one plaque, fed by the one module');
    assert.equal((meta.match(/data-light-scene/g) || []).length, 1, 'one scene for the recorded line');
    // The engraving's layers, and the letters count that sizes them.
    for (const part of ['sg-engraving-scene', 'sg-word-metal',
        'sg-word-grain', 'sg-word-edge', 'sg-word-bounce',
        '--letters:4']) {
        assert.ok(meta.includes(part), part);
    }
    // The prototype rounds are settled and deleted, picker, parameters,
    // scenes and all. Old ?hero= links land on the engraving because
    // nothing reads the parameter anymore, and this guard is what keeps
    // a losing variant from creeping back in as a quick experiment.
    for (const dead of ['sg-phone', 'sg-screen', 'sg-msg', '?phone=', 'sg-peek',
        'sg-ticket', '--screen-left', 'glass-phone', 'liquid-glass',
        'sg-hero-picker', 'data-hero-pick', '?hero=', 'data-hero=',
        'sg-variant', 'sg-v-lighthouse', 'sg-v-card', 'sg-v-t1', 'sg-v-t2',
        'sg-v-t3', 'sg-v-e1', 'sg-v-e2', 'sg-v-e3', 'sg-titanium',
        'sg-plate-crest', 'sg-plate-mark', 'sg-word-light', 'sg-card-grid',
        'lighthouse.webp', 'membership-card.webp', '--cols:']) {
        assert.ok(!meta.includes(dead), dead);
    }
    // The letters count is plain arithmetic, so a three-letter name and a
    // five-letter name hold the frame without a hand-tuned exception.
    assert.ok(renderPage(base({ ticker: 'SPY', slug: 'spy-signal' }), live).includes('--letters:3'));
    assert.ok(renderPage(base({ ticker: 'GOOGL', slug: 'googl-signal' }), live).includes('--letters:5'));
    assert.ok(!/amex|american express|centurion/i.test(meta));
});

test('the prologue splits at a sentence and keeps every word', () => {
    const description = 'This channel trades weekly Zed options overnight, in both directions when the larger trend agrees. Zed rewards patience more than excitement. Its rallies can look unstoppable right before a pullback, so the engine refuses to pay up.';
    const { lead, body } = splitLead(description);
    assert.ok(lead.endsWith('larger trend agrees.'));
    assert.ok(body.startsWith('Zed rewards patience'));
    assert.equal(`${lead} ${body}`, description);
    // A short opener doesn't stand alone at display size, and copy with
    // no second sentence still gets a finished prologue.
    const short = splitLead('Zed gaps hard. The engine waits for the trend to agree before it pays for a contract. Risk stays attached to every entry it takes.');
    assert.ok(short.lead.startsWith('Zed gaps hard. The engine waits'));
    assert.equal(splitLead('One sentence only, and it carries the whole introduction by itself here.').body, '');
    const html = renderPage(base({ hero: { ...base().hero, description } }), live);
    assert.ok(html.includes(`<p class="sg-intro-lead">${lead}</p>`));
    assert.ok(html.includes(`<p class="sg-intro-body">${body}</p>`));
    // Proof before the ask, and the ask before the reading starts.
    assert.ok(html.indexOf('data-plaque') < html.indexOf('Book a demo'));
    assert.ok(html.indexOf('Book a demo') < html.indexOf('sg-intro-lead'));
});

test('numerals keep their descenders and text never waits on an animation', async () => {
    const { readFile } = await import('node:fs/promises');
    const [css, js] = await Promise.all([
        readFile(new URL('../../assets/css/signal-page.css', import.meta.url), 'utf8'),
        readFile(new URL('../../assets/js/signal-page-reveal.js', import.meta.url), 'utf8'),
    ]);
    // Playfair's old-style 3 and 4 hang .15em below the baseline, and
    // background-clip paints nothing outside the box, so a tight line
    // box cuts them flat. The box stays a full em with room underneath,
    // and no filter sits over the clipped text for WebKit to slice.
    const numeral = css.match(/\.sg-numeral \{[^}]+\}/)[0];
    assert.ok(numeral.includes('line-height: 1;'));
    assert.ok(numeral.includes('padding-bottom: .16em;'));
    assert.ok(!numeral.includes('filter:'));
    // Same trap in the hero, found on QQQ: a three-letter ticker sets at
    // 39cqw inside a 38cqw scene, and Q tails and the J hook land 5cqw
    // below the floor. The word box keeps its symmetric extra air, so
    // the clip never meets a descender and the glyphs don't move.
    const word = css.match(/\.sg-engraving-word \{[^}]+\}/)[0];
    assert.ok(word.includes('inset: -9cqw 0;'));
    // And the same trap a third time, in the hub rows, where QQQ's tails
    // and JPM's hook ran to 1.104em inside a 1em box. The padding and
    // the negative margins that hand it back stay together.
    const hub = css.match(/\.sg-hub-ticker \{[^}]+\}/)[0];
    assert.ok(hub.includes('padding: 0 .02em .18em .04em;'));
    assert.ok(hub.includes('margin: 0 -.02em -.18em -.04em;'));
    // This bug has now arrived three times, once per clipped surface,
    // because nothing forced a new one to be measured. Every selector
    // that clips a background to text must be on this list, and each
    // one above carries the room its glyphs need. Adding a clipped
    // surface without measuring its ink box fails here first.
    const clipped = [...css.matchAll(/([^{}]+)\{[^{}]*background-clip: text;[^{}]*\}/g)]
        .map(m => m[1].trim().split('\n').pop().trim());
    assert.deepEqual([...new Set(clipped)].sort(), [
        '.sg-hub-row.is-shadow .sg-hub-ticker',
        '.sg-hub-ticker',
        '.sg-numeral',
        '.sg-word-grain',
        '.sg-word-metal',
    ]);
    // The hub rows carry no pool or shadow at all. A per-row light
    // clipped twenty rows at the same x and read as one hard vertical
    // line, and even faded properly it still read as a shadow, so it
    // came out entirely. Rows sit on flat page ink, separated by the
    // hairline alone, which fades in from transparent.
    assert.ok(!css.includes('.sg-hub-row::after'));
    assert.ok(!/\.sg-hub-row[^{]*\{[^}]*radial-gradient/.test(css));
    // And the hub carries no hue in its background, either. Cooling
    // the washes only traded sepia for purple-grey, so the stage pools,
    // bridge radials, and dust all came out, the flower went fully
    // neutral, and the close sits on flat page ink. No hub-scoped rule
    // may paint a radial wash back in. The one allowed light is
    // pricing's vine trace on the flower: global.css masks it with the
    // engraving itself, so it paints petals only, never background.
    // It must stay desaturated, and the background layers around it
    // must stay dead.
    assert.ok(!/\.sg-hub[^{]*\{[^}]*radial-gradient/.test(css));
    const vine = css.match(/\.sg-hub-hero \.sg-hero-floral::after \{[^}]+\}/)[0];
    assert.ok(vine.includes('saturate(.5)'), 'the flower light stays well under pricing saturation');
    assert.ok(!vine.includes('background'), 'the hub tunes pricing vine light, it does not paint its own');
    // Channel pages got the same call after the hues showed up there:
    // no radial wash paints anywhere in this stylesheet, and the dust
    // and blurred depth word are gone from the markup, not just hidden.
    // Light belongs to things themselves now: the masked vine on the
    // flower, the trade line and thread, the metal rims, gold type.
    assert.ok(!css.includes('radial-gradient'), 'no background wash on any signal page');
    for (const dead of ['.sg-stage::before', '.sg-intro::before', '.sg-nons::before',
        '.sg-hero-floral::before', '.sg-engraving-dust', '.sg-word-depth',
        '#201e1c', 'text-shadow: 0 0']) {
        assert.ok(!css.includes(dead), dead);
    }
    assert.ok(css.includes('.sg-close {') && css.includes('background: #07080b;'));
    // Separation without pools: a fading hairline between setup chapters.
    assert.ok(css.includes('.sp-setup + .sp-setup::before'));
    assert.ok(css.includes('.sg-hub-close { background: #07080b; }'));
    assert.ok(css.includes('filter: grayscale(1)'));
    const hairline = css.match(/\.sg-hub-row::before \{[^}]+\}/)[0];
    assert.ok(hairline.includes('linear-gradient(90deg, transparent,'));
    // The hidden reveal state only exists under the class the script adds
    // once it has an observer, never on its own.
    assert.ok(!/^\.sp-reveal \{[^}]*opacity: 0/m.test(css));
    assert.ok(css.includes('.sp-reveal-armed .sp-reveal { opacity: 0;'));
    assert.ok(js.includes("classList.add('sp-reveal-armed')"));
    assert.ok(js.indexOf('IntersectionObserver') < js.indexOf('sp-reveal-armed'));
});

test('contract and risk notes keep one axis at every width', async () => {
    const { readFile } = await import('node:fs/promises');
    const css = await readFile(new URL('../../assets/css/signal-page.css', import.meta.url), 'utf8');
    // Run-in labels were the bug: the first line started after the label,
    // wrapped lines jumped back to the left edge, and two labels of
    // different widths aligned with nothing. The notes stay a grid, with
    // labels in one margin column and text hanging in one column beside
    // them, and the grid owns the baseline.
    assert.ok(!/\.sg-inscription (dt|dd) \{[^}]*display: inline/.test(css));
    const rows = [...css.matchAll(/\.sg-inscription > div \{[^}]+\}/g)].map(m => m[0]);
    assert.ok(rows.length >= 2);
    assert.ok(rows[0].includes('display: grid;'));
    assert.ok(rows[0].includes('align-items: baseline;'));
    for (const row of rows) assert.ok(row.includes('grid-template-columns:'), row);
    // The phone column is narrower than the desktop one rather than the
    // desktop layout stretched or the phone layout inflated.
    assert.ok(rows[0].includes('104px'));
    assert.ok(rows.some(r => r.includes('84px')));
});

test('signal assets carry a hash of their own bytes, so caches cannot pair old with new', async () => {
    const { createHash } = await import('node:crypto');
    const { readFileSync } = await import('node:fs');
    const html = renderPage(base(), live);
    for (const rel of ['assets/css/signal-page.css', 'assets/js/signal-page-reveal.js',
        'assets/js/signal-latest-trade.mjs']) {
        const hash = createHash('sha256')
            .update(readFileSync(new URL(`../../${rel}`, import.meta.url))).digest('hex').slice(0, 10);
        assert.ok(html.includes(`../../${rel}?v=${hash}`), `${rel} should name its current bytes`);
    }
    // The mirror rewriter keeps the query, so trailing-slash pages pair
    // the same way rather than falling back to unversioned URLs.
    const { rewriteRelativeUrls } = await import('../build-trailing-slash-mirrors.mjs');
    assert.match(rewriteRelativeUrls(html, 'pages/signals'),
        /\/assets\/js\/signal-latest-trade\.mjs\?v=[0-9a-f]{10}/);
});
