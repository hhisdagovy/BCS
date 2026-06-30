#!/usr/bin/env node
/**
 * Unit tests for briefing.html parser/formatting functions (extracted via vm).
 * Run: node scripts/test-briefing-parser.mjs
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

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
  .replace(/const wrap = document\.getElementById\([^)]+\);/, 'const wrap = null;')
  .replace(/async function fetchRelated[\s\S]*?load\(\);[\s\S]*$/, '');

const ctx = { URL, console };
vm.createContext(ctx);
vm.runInContext(script, ctx);

const {
  formatInline, parseBody, parseSources, renderSourceCards,
  renderSegment, buildIntelBar
} = ctx;

const failures = [];
function assert(cond, msg) {
  if (!cond) failures.push(msg);
}

const boldHtml = formatInline('**The Close** Indexes finished mixed.');
assert(!boldHtml.includes('**'), 'bold: no leakage');
assert(boldHtml.includes('<strong>The Close</strong>'), 'bold: strong tag');

const linkHtml = formatInline('See [CNBC](https://www.cnbc.com/) for more.');
assert(linkHtml.includes('<a href="https://www.cnbc.com/"'), 'link: href');
assert(!linkHtml.includes(']('), 'link: no markdown');

const parsed = parseBody('**The Close**\n\nMarkets ended higher. Breadth improved.');
assert(
  parsed.html.includes('<h2>The Close</h2>') || parsed.html.includes('<h3>The Close</h3>'),
  'parseBody: heading'
);
assert(!parsed.html.includes('**'), 'parseBody: no leakage');

const sources = parseSources('- CNBC (Jun 30) — supports move — https://www.cnbc.com/x');
const cards = renderSourceCards(sources);
assert(cards.includes('View Source'), 'sources: label');
assert(cards.includes('href="https://www.cnbc.com/x"'), 'sources: href');
assert(!/>https?:\/\//.test(cards.replace(/href="[^"]+"/g, '')), 'sources: no visible URL');

const biasHtml = renderSegment('Lead. - AAPL: Bullish — up - MSFT: Bearish — down');
assert(biasHtml.includes('bd-bias-grid'), 'bias: grid');

const passthrough = parseBody('<p>Legacy HTML</p>');
assert(passthrough.html === '<p>Legacy HTML</p>', 'passthrough');

const bar = buildIntelBar(
  { edition: 'morning', published_at: '2026-06-30T12:00:00Z', read_minutes: 5, tickers: ['AAPL'] },
  { alertCount: 0, marketBias: '' }
);
assert(bar.includes('Morning Edition'), 'intel: edition');

if (failures.length) {
  console.error('FAILURES:');
  failures.forEach(f => console.error(' -', f));
  process.exit(1);
}
console.log('test-briefing-parser: all checks passed');