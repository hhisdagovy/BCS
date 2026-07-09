// Structural checks for Q3 Earnings Calendar ship (guides expansion deferred).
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

console.log('Q3 earnings surface\n');

ok('earnings-calendar.html', exists('earnings-calendar.html'));
ok('earnings-calendar-app.js', exists('assets/js/pages/earnings-calendar-app.js'));
ok('earnings-calendar.css', exists('assets/css/pages/earnings-calendar.css'));
ok('bcs-earnings-core.mjs', exists('assets/js/bcs-earnings-core.mjs'));

const page = read('earnings-calendar.html');
ok('page loads app module', page.includes('earnings-calendar-app.js'));
ok('page has auth gate', page.includes('bcs-auth-pending'));
ok('page is desk not research jargon hero', /Know the print/i.test(page) && !/event study/i.test(page));
ok('page has rail + desk + plays mounts', page.includes('ec-rail') && page.includes('ec-desk') && page.includes('ec-plays'));
ok('page has no sticky action bar', !page.includes('ec-actionbar'));
ok('page has hero class', page.includes('ec-hero'));
ok('page has expand details pattern', page.includes('<details') || page.includes('ec-more'));
ok('page has client-need comment or lede', /Catalyst desk|before it hits/i.test(page));

const app = read('assets/js/pages/earnings-calendar-app.js');
ok('app imports core', app.includes('bcs-earnings-core.mjs'));
ok('app uses Finnhub + Polygon', app.includes('finnhub.io') && app.includes('polygon.io'));
ok('app renders methodology fence', app.includes('METHODOLOGY_FENCE'));
ok('app uses posture + plain english', app.includes('postureForDays') && app.includes('historyPlainEnglish'));
ok('app builds timeline rail', app.includes('buildTimelineRail'));
ok('app has no action bar renderer', !app.includes('renderActionBar'));
ok('app collapses long copy', app.includes('<details') || app.includes('ec-more'));
ok('CLAUDE rule 15 client-first', /Client service need first/i.test(read('CLAUDE.md')));
ok('AGENTS client-first', /Client service need first/i.test(read('AGENTS.md')));

ok('5 equity tickers', EQUITY_TICKERS.length === 5 && !EQUITY_TICKERS.includes('SPY'));
ok('5 scenario packs', Object.keys(SCENARIOS).length === 5);
ok('fence not Algo win rate', /not an Algo win rate/i.test(METHODOLOGY_FENCE));

const chips = read('assets/js/earnings-calendar.js');
ok('dashboard chips → earnings-calendar.html', chips.includes('earnings-calendar.html'));

// Source of truth for Tools dropdown is assets/data/nav-manifest.json
const dataManifest = JSON.parse(read('assets/data/nav-manifest.json'));
const tools = dataManifest.toolsLinks || [];
ok(
  'nav-manifest.json tools includes Earnings',
  tools.some((t) => t.href === 'earnings-calendar' && /earnings/i.test(t.label))
);
const jsManifest = read('assets/js/nav-manifest.js');
ok('nav-manifest.js includes earnings-calendar', jsManifest.includes('earnings-calendar'));
ok('nav-component fallback includes Earnings', read('assets/js/nav-component.js').includes('earnings-calendar'));

// GUIDE_PAGES targets must exist (existing library only)
for (const p of Object.values(GUIDE_PAGES)) {
  ok('GUIDE_PAGES target ' + p, exists(p));
}

// Removed factory guides must stay gone
const removed = [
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
for (const slug of removed) {
  ok('removed guide ' + slug, !exists('pages/guides/' + slug + '.html'));
}

const guideFiles = fs
  .readdirSync(path.join(root, 'pages/guides'))
  .filter((f) => f.endsWith('.html'));
ok('guide count back to 17', guideFiles.length === 17);

ok('no options-flow app module', !exists('assets/js/pages/options-flow-app.js'));

const rm = read('roadmap.html');
ok('roadmap hero 13 guides', rm.includes('data-target="13"'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
