#!/usr/bin/env node
/* Tests for the briefing static generator (scripts/build-briefings.mjs) and
   the shared renderers it uses. No network: fixtures are inline, failure
   paths are exercised by spawning the CLI as a subprocess.
   Run: node scripts/test-build-briefings.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { pageHtml, buildSitemapXml, checkRows, emptyBiasCards } from './build-briefings.mjs';
import { composeBriefingHtml } from '../assets/js/bd-render.mjs';
import { initialArchiveHtml, frontHtml, archiveRowsHtml, moreButtonProps } from '../assets/js/bd-archive.mjs';

const repoRoot = dirname(fileURLToPath(new URL('..', import.meta.url)));

const MORNING = {
    slug: 'bcs-morning-2026-11-16',
    edition: 'morning',
    issue_no: null,
    title: 'Nvidia reports Tuesday, Asia sold chips overnight',
    dek: 'SPY holds its range into Nvidia earnings while Asia sells semiconductors.',
    body: '**Tape & Breadth**\n\nSPY enters the session at $690.12 after a +0.42% move. QQQ at $630.44 (+0.31%).\n\n**Per-Ticker Bias**\n\n- SPY: Neutral. Range-bound into earnings.\n- NVDA: Bullish. Earnings after the bell Tuesday.\n\n**Sources & Context:**\n- Reuters (Nov 16) — Chip stocks fall in Asia — https://example.com/reuters-asia',
    tickers: ['SPY', 'NVDA', 'QQQ'],
    read_minutes: 4,
    published_at: '2026-11-16T13:45:57.933769+00:00'
};
const POSTMARKET = {
    slug: 'bcs-postmarket-2026-11-13',
    edition: 'postmarket',
    issue_no: null,
    title: 'Cooler PPI, hotter yields, Nvidia falls again',
    dek: 'PPI cooled but yields rose, and Nvidia fell for a second straight session.',
    body: '**The Close**\n\nSPY closed at $685.20, -0.31%, with a session range of $682.10-$688.90.\n\n**Sources & Context:**\n- Bloomberg (Nov 13) — PPI cools — https://example.com/bloomberg-ppi',
    tickers: ['SPY', 'AAPL'],
    read_minutes: 3,
    published_at: '2026-11-13T21:47:59.001736+00:00'
};
const STATIC_URLS = [
    { loc: 'https://bcs.ad/', lastmod: '2026-10-13' },
    { loc: 'https://bcs.ad/briefings', lastmod: '2026-10-13' }
];

test('pageHtml carries the full SEO surface in the raw page', () => {
    const html = pageHtml(MORNING, composeBriefingHtml(MORNING, [POSTMARKET]));
    assert.ok(html.includes('<title>Nvidia reports Tuesday, Asia sold chips overnight - The Briefing Desk - Blue Chip Signals</title>'), 'title');
    assert.ok(html.includes('<meta name="description" content="SPY holds its range into Nvidia earnings while Asia sells semiconductors.">'), 'meta description from dek');
    assert.ok(html.includes('<link rel="canonical" href="https://bcs.ad/briefings/bcs-morning-2026-11-16/">'), 'canonical');
    assert.ok(html.includes('<meta property="og:type" content="article">'), 'og:type');
    assert.ok(html.includes('<meta property="og:url" content="https://bcs.ad/briefings/bcs-morning-2026-11-16/">'), 'og:url');
    assert.ok(html.includes('"@type":"Article"'), 'Article schema');
    assert.ok(html.includes('"datePublished":"2026-11-16T13:45:57.933769+00:00"'), 'datePublished');
    assert.ok(html.includes('class="bd-art-title"'), 'article h1 in raw HTML');
    assert.ok(html.includes('SPY enters the session'), 'body prose in raw HTML');
    assert.ok(html.includes('data-static-slug="bcs-morning-2026-11-16"'), 'static slug marker');
    assert.ok(!html.includes('Loading briefing'), 'no loading shell');
    assert.ok(!html.includes('bluechipsignals.online'), 'no old-domain references');
    assert.ok(html.includes('src="/assets/js/nav-component.js"'), 'root-absolute nav script');
    assert.ok(html.includes('src="/assets/images/crest-logo.webp"'), 'root-absolute crest logo');
});

test('composeBriefingHtml links tickers to per-symbol pages and related to clean URLs', () => {
    const html = composeBriefingHtml(MORNING, [POSTMARKET]);
    assert.ok(html.includes('<a class="bd-chip" href="/pages/signals/spy-signal">SPY</a>'), 'SPY chip links to its signal page');
    assert.ok(html.includes('<a class="bd-chip" href="/pages/signals/nvda-signal">NVDA</a>'), 'NVDA chip links to its signal page');
    assert.ok(html.includes('<span class="bd-chip">QQQ</span>'), 'QQQ has no signal page, stays a plain chip');
    assert.ok(html.includes('<a class="bd-more-card" href="/briefings/bcs-postmarket-2026-11-13/">'), 'related card uses the clean URL');
    assert.ok(!html.includes('/briefing?slug='), 'no query-string briefing links');
});

test('buildSitemapXml keeps static URLs and appends briefings newest first', () => {
    const xml = buildSitemapXml(STATIC_URLS, [MORNING, POSTMARKET]);
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'xml declaration');
    assert.ok(xml.includes('<loc>https://bcs.ad/</loc><lastmod>2026-10-13</lastmod>'), 'static URL preserved');
    assert.ok(xml.includes('<loc>https://bcs.ad/briefings/bcs-morning-2026-11-16/</loc><lastmod>2026-11-16</lastmod>'), 'morning lastmod is the published date');
    assert.ok(xml.includes('<loc>https://bcs.ad/briefings/bcs-postmarket-2026-11-13/</loc><lastmod>2026-11-13</lastmod>'), 'postmarket lastmod is the published date');
    assert.ok(xml.indexOf('bcs-morning-2026-11-16') < xml.indexOf('bcs-postmarket-2026-11-13'), 'newest first');
});

test('checkRows rejects bad input instead of generating broken pages', () => {
    assert.doesNotThrow(() => checkRows([MORNING, POSTMARKET]));
    const badSlug = { ...MORNING, slug: '../escape' };
    assert.throws(() => checkRows([badSlug]), /bad slug/);
    const badSlug2 = { ...MORNING, slug: 'BCS Morning!' };
    assert.throws(() => checkRows([badSlug2]), /bad slug/);
    assert.throws(() => checkRows([{ ...MORNING, title: '  ' }]), /no title/);
    assert.throws(() => checkRows([{ ...MORNING, published_at: 'not-a-date' }]), /published_at/);
    assert.throws(() => checkRows([{ ...MORNING, body: '   ' }]), /empty body/);
    assert.throws(() => checkRows([{ ...MORNING, edition: 'midday' }]), /unknown edition/);
    assert.throws(() => checkRows([MORNING, { ...MORNING }]), /duplicate slug/);
});

test('initialArchiveHtml renders the lead, rows, count, and more button', () => {
    const all = [MORNING, POSTMARKET];
    const { leadHtml, archiveHtml, countText, moreButton } = initialArchiveHtml(all);
    assert.ok(leadHtml.includes('Nvidia reports Tuesday'), 'lead is the newest issue');
    assert.ok(leadHtml.includes('/briefings/bcs-morning-2026-11-16'), 'lead links to the clean URL');
    assert.ok(leadHtml.includes('Cooler PPI'), 'second issue is a side card');
    assert.ok(archiveHtml.includes('No further briefings'), 'empty archive state when fewer than 4 issues');
    assert.equal(countText, '', 'no count when the archive is empty');
    assert.equal(moreButton.hidden, true, 'no more button when nothing remains');
    const many = Array.from({ length: 12 }, (_, i) => ({ ...MORNING, slug: `bcs-morning-2026-11-${String(i + 1).padStart(2, '0')}`, title: `Issue ${i + 1}` }));
    const big = initialArchiveHtml(many);
    assert.ok(big.archiveHtml.includes('Issue 4'), 'archive starts after the lead and side cards');
    assert.ok(!big.archiveHtml.includes('Issue 10'), 'only the first 6 archive rows are visible');
    assert.equal(big.countText, 'Showing 6 of 9 issues', 'count text');
    assert.equal(big.moreButton.hidden, false, 'more button visible when rows remain');
    assert.ok(big.moreButton.text.startsWith('Show 3 older issues'), 'more button offers the next step');
});

test('archive helpers match the browser pagination', () => {
    assert.equal(moreButtonProps(0).hidden, true);
    assert.equal(moreButtonProps(9).text, 'Show 8 older issues · 9 remaining');
    assert.equal(moreButtonProps(1).text, 'Show 1 older issue · 1 remaining');
    assert.equal(frontHtml(null, []), '');
    assert.equal(archiveRowsHtml([]), '');
});

function runCli(env) {
    try {
        execFileSync('node', ['scripts/build-briefings.mjs'], {
            cwd: repoRoot,
            env: { ...process.env, ...env },
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 30000
        });
        return 0;
    } catch (e) {
        return e.status;
    }
}

test('CLI fails closed with no Supabase credentials', () => {
    const env = { ...process.env };
    delete env.SUPABASE_URL;
    delete env.SUPABASE_PUBLISHABLE_KEY;
    const code = runCli({ SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '' });
    assert.notEqual(code, 0, 'missing credentials must exit non-zero');
});

test('CLI fails closed when Supabase is unreachable', () => {
    const code = runCli({
        SUPABASE_URL: 'http://127.0.0.1:1',
        SUPABASE_PUBLISHABLE_KEY: 'test-key'
    });
    assert.notEqual(code, 0, 'unreachable Supabase must exit non-zero');
});

test('inline links: signal paths lowercase, internal stays in tab, external opens a new one', () => {
    const body = '**The Session**\n\n[Nvidia](https://bcs.ad/pages/signals/NVDA-signal) fell, the [S&P 500](/pages/signals/SPY-signal) rose, and [Reuters reports](https://example.com/story) the rest.\n\n**Sources & Context:**\n- Reuters (Dec 18) — Story — https://example.com/story';
    const html = composeBriefingHtml({ ...POSTMARKET, body }, []);
    assert.ok(html.includes('<a href="https://bcs.ad/pages/signals/nvda-signal">Nvidia</a>'), 'uppercase signal URL normalized, same tab');
    assert.ok(html.includes('<a href="/pages/signals/spy-signal">S&amp;P 500</a>'), 'root-relative internal link renders and normalizes');
    assert.ok(html.includes('<a href="https://example.com/story" target="_blank" rel="noopener noreferrer">Reuters reports</a>'), 'external keeps the new tab');
    assert.ok(!/pages\/signals\/[A-Z]/.test(html), 'no uppercase signal path survives');
});

test('Names cards keep their note text, long links included, and the guard catches a bare card', () => {
    const close = { ...POSTMARKET, body: '**The Session**\n\nStocks rose.\n\n**The Names**\n\n- AAPL: Apple closed up. It was the laggard.\n- AMZN: Amazon closed up. It rose even as [New York City passed a bill Amazon said will push its delivery operations out of the city](https://example.com/amzn-bill).\n- META: Meta closed up. [Stocktwits reported](https://example.com/meta) that a product is coming.\n- TSLA: [Tesla](https://bcs.ad/pages/signals/tsla-signal) closed up, the biggest gain of the group: [Benzinga reported a rival bet as robotaxis threaten ride-hailing](https://example.com/tsla-robotaxis).\n\n**Tomorrow**\n\n- Watch the open.' };
    const html = composeBriefingHtml(close, []);
    for (const needle of ['Amazon closed up', 'push its delivery operations', 'Tesla', 'robotaxis threaten ride-hailing']) {
        assert.ok(html.includes(needle), `note text renders: ${needle}`);
    }
    assert.deepEqual(emptyBiasCards(html), [], 'no bare cards in a healthy render');
    assert.deepEqual(emptyBiasCards('<div class="bd-bias-ticker">AMZN</div>\n  <div class="bd-bias-note"></div>'), ['AMZN'], 'empty note is caught');
    assert.deepEqual(emptyBiasCards('<div class="bd-bias-ticker">TSLA</div>\n</div>'), ['TSLA'], 'missing note is caught');
});

test('a chip needs a card behind it when the page has a Names section', () => {
    const close = { ...POSTMARKET, tickers: ['SPY','AAPL','AMZN','META'], body: '**The Session**\n\nStocks rose.\n\n**The Names**\n\n- AAPL: Apple closed up.\n- AMZN: Amazon closed up.\n- META: Meta closed up.\n\n**Tomorrow**\n\n- Watch.' };
    const html = composeBriefingHtml(close, []);
    assert.ok(!html.includes('spy-signal'), 'cardless SPY chip is gone');
    assert.ok(html.includes('3 covered'), 'coverage count matches the cards');
    const morning = composeBriefingHtml({ ...POSTMARKET, tickers: ['SPY','AAPL'] }, []);
    assert.ok(morning.includes('spy-signal'), 'a page with no card section keeps its coverage chips');
});
