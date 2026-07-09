// Structural checks for Q3 Earnings Calendar + Expanded Guides ship.
// Runs against the real files on disk (no re-implementation of product logic).
//
//   node scripts/test-q3-earnings-guides-surface.mjs

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  EQUITY_TICKERS,
  SCENARIOS,
  METHODOLOGY_FENCE,
  GUIDE_PAGES
} from '../assets/js/bcs-earnings-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
let failed = 0;

function ok(label, cond) {
  if (cond) passed += 1;
  else {
    failed += 1;
    console.log('  FAIL ' + label);
  }
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function exists(rel) {
  return fs.existsSync(path.join(root, rel));
}

console.log('Q3 earnings + guides surface\n');

// Page + app + css
ok('earnings-calendar.html', exists('earnings-calendar.html'));
ok('earnings-calendar-app.js', exists('assets/js/pages/earnings-calendar-app.js'));
ok('earnings-calendar.css', exists('assets/css/pages/earnings-calendar.css'));
ok('bcs-earnings-core.mjs', exists('assets/js/bcs-earnings-core.mjs'));

const page = read('earnings-calendar.html');
ok('page loads app module', page.includes('earnings-calendar-app.js'));
ok('page has auth gate', page.includes('bcs-auth-pending'));
ok('page has scenario + history mounts', page.includes('ec-scenario') && page.includes('ec-history'));
ok('page defers options flow', /options flow/i.test(page) && /deferred/i.test(page));

const app = read('assets/js/pages/earnings-calendar-app.js');
ok('app imports core', app.includes('bcs-earnings-core.mjs'));
ok('app uses Finnhub + Polygon', app.includes('finnhub.io') && app.includes('polygon.io'));
ok('app renders methodology fence', app.includes('METHODOLOGY_FENCE'));
ok('app has bullish+bearish paths', app.includes('Bullish') && app.includes('Bearish'));

// Core contracts
ok('5 equity tickers', EQUITY_TICKERS.length === 5 && !EQUITY_TICKERS.includes('SPY'));
ok('5 scenario packs', Object.keys(SCENARIOS).length === 5);
ok('fence mentions not Algo win rate', /not an Algo win rate/i.test(METHODOLOGY_FENCE));

// Chips link to hub
const chips = read('assets/js/earnings-calendar.js');
ok('dashboard chips → earnings-calendar.html', chips.includes('earnings-calendar.html'));

// Nav tools
const manifest = read('assets/js/nav-manifest.js');
ok('nav-manifest Earnings', manifest.includes('earnings-calendar'));
const nav = read('assets/js/nav-component.js');
ok('nav-component Earnings', nav.includes('earnings-calendar'));

// 10 advanced guides
const advanced = [
  'spy-scalping-playbook',
  'meta-swing-earnings',
  'spy-macro-driven-setups',
  'spy-sector-rotation',
  'aapl-earnings-defined-risk',
  'nvda-earnings-gap-playbook',
  'tsla-swing-overnight-risk',
  'amzn-event-driven-swings',
  'spy-scale-and-hold',
  'aapl-session-structure'
];
for (const slug of advanced) {
  ok('guide ' + slug, exists('pages/guides/' + slug + '.html'));
  const html = read('pages/guides/' + slug + '.html');
  ok(slug + ' has requirePlan', html.includes('requirePlan'));
  ok(slug + ' links earnings calendar', html.includes('earnings-calendar'));
}

const guideFiles = fs.readdirSync(path.join(root, 'pages/guides')).filter((f) => f.endsWith('.html'));
ok('total guides >= 27', guideFiles.length >= 27);
ok('exactly 27 guides', guideFiles.length === 27);

// GUIDE_PAGES targets exist
for (const p of Object.values(GUIDE_PAGES)) {
  ok('GUIDE_PAGES target ' + p, exists(p));
}

// No options flow product module introduced
ok('no options-flow app module', !exists('assets/js/pages/options-flow-app.js'));

// Roadmap count
const rm = read('roadmap.html');
ok('roadmap hero 27 guides', rm.includes('data-target="27"'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
