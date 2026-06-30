#!/usr/bin/env node
/**
 * Unit + integration tests for briefing.html parser and render path.
 * Run: node scripts/test-briefing-parser.mjs
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import {
  morningWithBiasAndSources,
  postmarketBullets,
  minimalProse,
  legacyHtml,
  sampleRecord,
  minimalRecord,
  bareRecord,
} from './fixtures/briefing-samples.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(root, 'briefing.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scriptMatch = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!scriptMatch) {
  console.error('FAIL: could not extract script from briefing.html');
  process.exit(1);
}

let script = scriptMatch[1]
  .replace(/import\s+\{[^}]+\}\s+from\s+[^;]+;/, '')
  .replace(/const wrap = document\.getElementById\([^)]+\);/, 'var wrap = state.wrap;')
  .replace(/async function fetchRelated[\s\S]*?function render/, 'function render')
  .replace(/load\(\);[\s\S]*$/, '');

const endCta = { style: { display: 'none' } };
const state = { wrap: { innerHTML: '' } };
const ctx = {
  URL,
  console,
  state,
  document: {
    title: '',
    getElementById: (id) => (id === 'bd-end-cta' ? endCta : null),
  },
};
vm.createContext(ctx);
vm.runInContext(script, ctx);

const {
  formatInline, parseBody, parseSources, renderSourceCards,
  renderSegment, buildIntelBar, buildRailHtml, extractMeta, render,
  findCitationsStart, countBiasItems,
} = ctx;

const failures = [];
function assert(cond, msg) {
  if (!cond) failures.push(msg);
}

// ── Inline markdown ──
const boldHtml = formatInline('**The Close** Indexes finished mixed.');
assert(!boldHtml.includes('**'), 'bold: no leakage');
assert(boldHtml.includes('<strong>The Close</strong>'), 'bold: strong tag');

const linkHtml = formatInline('See [CNBC](https://www.cnbc.com/) for more.');
assert(linkHtml.includes('<a href="https://www.cnbc.com/"'), 'link: href');
assert(!linkHtml.includes(']('), 'link: no markdown');

// ── Real fixture: morning brief with bias + sources ──
const morningParsed = parseBody(morningWithBiasAndSources);
assert(
  morningParsed.html.includes('<h2>The Open</h2>') || morningParsed.html.includes('<h3>The Open</h3>'),
  'fixture: The Open heading'
);
assert(!morningParsed.html.includes('**'), 'fixture: no markdown leakage');
assert(morningParsed.html.includes('bd-bias-grid'), 'fixture: bias grid from Per-Ticker Bias');
assert(morningParsed.sources.length >= 2, 'fixture: sources parsed');
assert(countBiasItems(morningWithBiasAndSources) >= 2, 'fixture: countBiasItems');

const citeStart = findCitationsStart(morningWithBiasAndSources);
assert(citeStart > 0, 'fixture: findCitationsStart locates block');

const cards = renderSourceCards(morningParsed.sources);
assert(cards.includes('View Source'), 'sources: label');
assert(!/>https?:\/\//.test(cards.replace(/href="[^"]+"/g, '')), 'sources: no visible URL');

// ── Postmarket bullets + link ──
const postParsed = parseBody(postmarketBullets);
assert(postParsed.html.includes('<strong>The Close</strong>') || postParsed.html.includes('<h'), 'post: close section');
assert(postParsed.html.includes('<a href="https://www.cnbc.com/close/"'), 'post: markdown link rendered');

// ── Minimal prose ──
const minParsed = parseBody(minimalProse);
assert(minParsed.html.includes('<p>'), 'minimal: paragraphs');
assert(minParsed.sources.length === 0, 'minimal: no sources');

// ── HTML passthrough ──
const passthrough = parseBody(legacyHtml);
assert(passthrough.html === legacyHtml, 'passthrough: HTML unchanged');

// ── Intel bar: no masthead duplicates ──
const bar = buildIntelBar(sampleRecord, { alertCount: 0, marketBias: 'Bullish lean' });
assert(!bar.includes('Morning Edition'), 'intel: no edition duplicate');
assert(!bar.includes('June'), 'intel: no date duplicate');
assert(!bar.includes('4 min'), 'intel: no read time duplicate');
assert(bar.includes('4 covered'), 'intel: ticker count');
assert(bar.includes('Bullish lean'), 'intel: bias present');

const emptyBar = buildIntelBar(minimalRecord, { alertCount: 0, marketBias: '' });
assert(emptyBar === '', 'intel: hidden when no supplemental fields');

// ── render() integration (full template path) ──
render(sampleRecord, [
  { slug: 'other', title: 'Prior Brief', edition: 'postmarket', published_at: '2026-06-24T21:35:00Z' },
]);
const out = state.wrap.innerHTML;
assert(out.includes('bd-intel-bar'), 'render: intel bar');
assert(out.includes('bd-layout--has-rail'), 'render: rail layout class when rail has content');
assert(out.includes('bd-rail'), 'render: rail markup on desktop-capable template');
assert(out.includes('bd-source-card') || out.includes('bd-mobile-sources'), 'render: sources accessible');
assert(!out.includes('**'), 'render: no markdown in output');
assert(out.includes('bd-bias-grid') || out.includes('AAPL'), 'render: body content');

// Bare record: no rail panels → no aside, no rail layout class
state.wrap.innerHTML = '';
render(bareRecord, []);
const bareOut = state.wrap.innerHTML;
assert(!bareOut.includes('<aside class="bd-rail"'), 'render: no empty aside');
assert(!bareOut.includes('bd-layout--has-rail'), 'render: no rail class without rail content');

// ── CSS layout rules (static viewport contract) ──
assert(html.includes('.bd-rail {\n            display: none;'), 'css: rail hidden by default (mobile)');
assert(html.includes('@media (min-width: 1024px)'), 'css: desktop breakpoint');
assert(html.includes('.bd-layout--has-rail'), 'css: conditional rail layout class');
assert(html.includes('overflow-x: clip'), 'css: no horizontal scroll guard');

if (failures.length) {
  console.error('FAILURES:');
  failures.forEach(f => console.error(' -', f));
  process.exit(1);
}
console.log('test-briefing-parser: all checks passed (' + (failures.length) + ' failures)');