#!/usr/bin/env node
/** No-network unit tests for the trailing-slash mirror generator. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  buildMirrorHtml,
  ensureCanonical,
  listMirrorSources,
  mirrorPathFor,
  resolveRelativeUrl,
  rewriteRelativeUrls,
  setPlaceholderBase,
  sourcePathForLoc,
} from './build-trailing-slash-mirrors.mjs';

test('resolveRelativeUrl rewrites against the source directory', () => {
  assert.equal(resolveRelativeUrl('assets/css/x.css', ''), '/assets/css/x.css');
  assert.equal(
    resolveRelativeUrl('../../assets/css/x.css', 'pages/guides'),
    '/assets/css/x.css',
  );
  assert.equal(resolveRelativeUrl('../track-record', 'about'), '/track-record');
  assert.equal(
    resolveRelativeUrl('../faq#cat-duediligence', 'about'),
    '/faq#cat-duediligence',
  );
  assert.equal(
    resolveRelativeUrl('about/due-diligence.html', ''),
    '/about/due-diligence',
  );
  assert.equal(resolveRelativeUrl('track-record?x=1', ''), '/track-record?x=1');
});

test('resolveRelativeUrl leaves absolute, fragment, and scheme URLs alone', () => {
  assert.equal(resolveRelativeUrl('https://bcs.ad/pricing', ''), 'https://bcs.ad/pricing');
  assert.equal(resolveRelativeUrl('/assets/css/x.css', ''), '/assets/css/x.css');
  assert.equal(resolveRelativeUrl('#section', ''), '#section');
  assert.equal(resolveRelativeUrl('mailto:a@b.c', ''), 'mailto:a@b.c');
  assert.equal(resolveRelativeUrl('data:image/png;base64,AAA', ''), 'data:image/png;base64,AAA');
  assert.equal(resolveRelativeUrl('//cdn.example.com/x.js', ''), '//cdn.example.com/x.js');
});

test('rewriteRelativeUrls rewrites markup attrs, srcset, and meta refresh', () => {
  const html =
    '<link rel="stylesheet" href="assets/css/a.css">' +
    '<script src="../assets/js/b.js"></script>' +
    '<a href="track-record">T</a>' +
    '<img src="assets/i.png" srcset="assets/i.png 1x, assets/i@2x.png 2x">' +
    '<meta http-equiv="refresh" content="0; url=about/due-diligence.html">' +
    '<a href="https://bcs.ad/pricing">P</a><a href="#">top</a>';
  const out = rewriteRelativeUrls(html, '');
  assert.match(out, /href="\/assets\/css\/a\.css"/);
  assert.match(out, /src="\/assets\/js\/b\.js"/);
  assert.match(out, /href="\/track-record"/);
  assert.match(out, /srcset="\/assets\/i\.png 1x, \/assets\/i@2x\.png 2x"/);
  assert.match(out, /content="0; url=\/about\/due-diligence"/);
  assert.match(out, /href="https:\/\/bcs\.ad\/pricing"/);
  assert.match(out, /href="#"/);
});

test('rewriteRelativeUrls does not touch data-* attributes or script bodies', () => {
  const html =
    '<div data-href="assets/keep-me" data-src="assets/keep-too"></div>' +
    '<script>var u = "assets/not-a-link"; location.replace(\'x.html\');</script>';
  const out = rewriteRelativeUrls(html, '');
  assert.match(out, /data-href="assets\/keep-me"/);
  assert.match(out, /data-src="assets\/keep-too"/);
  assert.match(out, /var u = "assets\/not-a-link"/);
});

test('rewriteRelativeUrls leaves fragment-only style urls alone', () => {
  const html = '<svg><circle fill="url(#needleGlow)"/></svg>';
  assert.equal(rewriteRelativeUrls(html, 'pages/guides'), html);
});

test('ensureCanonical keeps an existing canonical and inserts a missing one', () => {
  const kept =
    '<head><title>T</title><link rel="canonical" href="https://bcs.ad/about/due-diligence"></head>';
  assert.equal(ensureCanonical(kept, 'https://bcs.ad/dd'), kept);
  const inserted = ensureCanonical(
    '<head><title>T</title></head>',
    'https://bcs.ad/briefing',
  );
  assert.match(inserted, /<link rel="canonical" href="https:\/\/bcs\.ad\/briefing">/);
  assert.ok(inserted.indexOf('<title>T</title>') < inserted.indexOf('rel="canonical"'));
});

test('setPlaceholderBase adds and deepens data-base on both placeholders', () => {
  const html =
    '<div id="nav-placeholder" data-nav-type="public"></div>' +
    '<div id="footer-placeholder" data-footer-type="standard-social" data-base=""></div>';
  const out = setPlaceholderBase(html, 3);
  assert.match(out, /<div id="nav-placeholder" data-nav-type="public" data-base="..\/..\/..\/">/);
  assert.match(
    out,
    /<div id="footer-placeholder" data-footer-type="standard-social" data-base="..\/..\/..\/">/,
  );
});

test('buildMirrorHtml rewrites a root page for depth 1', () => {
  const source =
    '<!DOCTYPE html><html><head><title>P</title>' +
    '<link rel="canonical" href="https://bcs.ad/pricing">' +
    '<link rel="stylesheet" href="assets/css/signal-style.css">' +
    '<script src="assets/js/nav-component.js"></script></head><body>' +
    '<div id="nav-placeholder" data-nav-type="public"></div>' +
    '<div id="footer-placeholder" data-footer-type="standard-social"></div>' +
    '<a href="terms">Terms</a><img src="assets/images/x.webp"></body></html>';
  const out = buildMirrorHtml(source, 'pricing.html');
  assert.match(out, /href="\/assets\/css\/signal-style\.css"/);
  assert.match(out, /src="\/assets\/js\/nav-component\.js"/);
  assert.match(out, /href="\/terms"/);
  assert.match(out, /src="\/assets\/images\/x\.webp"/);
  assert.match(out, /rel="canonical" href="https:\/\/bcs\.ad\/pricing"/);
  assert.match(out, /id="nav-placeholder" data-nav-type="public" data-base="\.\.\/"/);
  assert.match(out, /id="footer-placeholder" data-footer-type="standard-social" data-base="\.\.\/"/);
});

test('buildMirrorHtml deepens a guide page to depth 3', () => {
  const source =
    '<head><link rel="canonical" href="https://bcs.ad/pages/guides/spy-vix">' +
    '<link rel="stylesheet" href="../../assets/css/guide-style.css"></head><body>' +
    '<div id="nav-placeholder" data-nav-type="public" data-base="../../"></div>' +
    '<a href="../signals/spy-signal">SPY</a></body>';
  const out = buildMirrorHtml(source, 'pages/guides/spy-vix.html');
  assert.match(out, /href="\/assets\/css\/guide-style\.css"/);
  assert.match(out, /href="\/pages\/signals\/spy-signal"/);
  assert.match(out, /data-base="\.\.\/\.\.\/\.\.\/"/);
});

test('buildMirrorHtml keeps the dd redirect target and canonical', () => {
  const source =
    '<head><meta http-equiv="refresh" content="0; url=about/due-diligence.html">' +
    '<link rel="canonical" href="https://bcs.ad/about/due-diligence">' +
    '<script>(function(){window.location.replace(\'about/due-diligence.html\');})();</script></head>' +
    '<body><a href="about/due-diligence.html">Due Diligence</a></body>';
  const out = buildMirrorHtml(source, 'dd.html');
  assert.match(out, /content="0; url=\/about\/due-diligence"/);
  assert.match(out, /location\.replace\('\/about\/due-diligence'/);
  assert.match(out, /href="\/about\/due-diligence"/);
  assert.match(out, /rel="canonical" href="https:\/\/bcs\.ad\/about\/due-diligence"/);
});

test('sourcePathForLoc maps sitemap URLs and skips real directories', () => {
  assert.equal(sourcePathForLoc('https://bcs.ad/pricing'), 'pricing.html');
  assert.equal(sourcePathForLoc('https://bcs.ad/about/due-diligence'), 'about/due-diligence.html');
  assert.equal(sourcePathForLoc('https://bcs.ad/pages/signals/spy-signal'), 'pages/signals/spy-signal.html');
  assert.equal(sourcePathForLoc('https://bcs.ad/briefings'), 'briefings.html');
  assert.equal(sourcePathForLoc('https://bcs.ad/'), null);
  assert.equal(sourcePathForLoc('https://bcs.ad/playbook/'), null);
  assert.equal(sourcePathForLoc('https://bcs.ad/briefings/bcs-morning-2026-11-16'), null);
});

test('mirrorPathFor maps sources to their index mirrors', () => {
  assert.equal(mirrorPathFor('pricing.html'), 'pricing/index.html');
  assert.equal(mirrorPathFor('about/due-diligence.html'), 'about/due-diligence/index.html');
  assert.equal(
    mirrorPathFor('pages/guides/spy-vix.html'),
    'pages/guides/spy-vix/index.html',
  );
});

test('derived mirror list is exactly the 53 verified pages', async () => {
  const sources = await listMirrorSources();
  assert.equal(sources.length, 53);
  const expected = [
    'about.html',
    'about/due-diligence.html',
    'briefing.html',
    'briefings.html',
    'cancellation.html',
    'contact.html',
    'dd.html',
    'disclaimer.html',
    'faq.html',
    'legal.html',
    'pages/guides/aapl-options-volume.html',
    'pages/guides/aapl-orderly-pullbacks.html',
    'pages/guides/aapl-product-cycles.html',
    'pages/guides/amzn-aws-news.html',
    'pages/guides/amzn-prime-day.html',
    'pages/guides/amzn-support-resistance.html',
    'pages/guides/meta-ad-revenue-growth.html',
    'pages/guides/meta-earnings-trading.html',
    'pages/guides/meta-regulatory-news.html',
    'pages/guides/nvda-ai-sector-news.html',
    'pages/guides/nvda-earnings-history.html',
    'pages/guides/nvda-parabolic-moves.html',
    'pages/guides/spy-economic-data.html',
    'pages/guides/spy-support-resistance.html',
    'pages/guides/spy-vix.html',
    'pages/guides/tsla-delivery-production.html',
    'pages/guides/tsla-trend-following.html',
    'pages/signals.html',
    'pages/signals/aapl-signal.html',
    'pages/signals/amd-signal.html',
    'pages/signals/amzn-signal.html',
    'pages/signals/avgo-signal.html',
    'pages/signals/baba-signal.html',
    'pages/signals/coin-signal.html',
    'pages/signals/crm-signal.html',
    'pages/signals/googl-signal.html',
    'pages/signals/jpm-signal.html',
    'pages/signals/meta-signal.html',
    'pages/signals/msft-signal.html',
    'pages/signals/nflx-signal.html',
    'pages/signals/nvda-signal.html',
    'pages/signals/orcl-signal.html',
    'pages/signals/pltr-signal.html',
    'pages/signals/qqq-signal.html',
    'pages/signals/spcx-signal.html',
    'pages/signals/spy-signal.html',
    'pages/signals/tsla-signal.html',
    'pages/signals/tsm-signal.html',
    'pricing.html',
    'privacy.html',
    'refund.html',
    'terms.html',
    'track-record.html',
  ];
  assert.deepEqual(sources, expected);
  for (const forbidden of [
    'index.html',
    'account.html',
    'admin.html',
    'dashboard.html',
    'login.html',
    'signal-history.html',
    'dark-pool.html',
    'think-bank.html',
  ]) {
    assert.ok(!sources.includes(forbidden), `${forbidden} must not get a mirror`);
  }
});

test('generator --check passes on the committed tree', () => {
  const result = spawnSync(
    process.execPath,
    ['scripts/build-trailing-slash-mirrors.mjs', '--check'],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('404 page strips one trailing slash and leaves other URLs alone', async () => {
  const { readFile } = await import('node:fs/promises');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { runInNewContext } = await import('node:vm');
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const html = await readFile(join(root, '404.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const runWith = (pathname) => {
    let replaced = null;
    runInNewContext(script, {
      window: {
        location: {
          pathname,
          search: '?x=1',
          hash: '#y',
          replace: (url) => { replaced = url; },
        },
      },
    });
    return replaced;
  };
  assert.equal(runWith('/pricing/'), '/pricing?x=1#y');
  assert.equal(runWith('/pages/guides/spy-vix/'), '/pages/guides/spy-vix?x=1#y');
  assert.equal(runWith('/no-such-page'), null);
  assert.equal(runWith('/'), null);
});
