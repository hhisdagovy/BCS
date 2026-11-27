// Structural checks for Earnings blotter ship.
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

console.log('Q3 earnings blotter surface\n');

ok('earnings-calendar.html', exists('earnings-calendar.html'));
ok('earnings-calendar-app.js', exists('assets/js/pages/earnings-calendar-app.js'));
ok('earnings-calendar.css', exists('assets/css/pages/earnings-calendar.css'));

const page = read('earnings-calendar.html');
ok('auth gate', page.includes('bcs-auth-pending'));
ok('blotter table', page.includes('ec-blotter') && page.includes('ec-blotter-body'));
ok('inspect mount', page.includes('ec-inspect'));
ok('play cards mount', page.includes('ec-plays'));
ok('no sticky action bar', !page.includes('ec-actionbar'));
ok('hero restored', page.includes('ec-hero') && /Know the print/i.test(page));
ok('no hero glow element', !page.includes('ec-hero-glow'));
ok('full legal disclaimer', /Educational planning tool only/i.test(page) && /Risk Disclaimer/i.test(page));

const css = read('assets/css/pages/earnings-calendar.css');
ok('no hero glow class styles', !css.includes('.ec-hero-glow'));
ok('blotter styles present', css.includes('.ec-blotter'));
ok('play card styles present', css.includes('.ec-play-rip'));
ok('inspect drawer styles', css.includes('.ec-inspect'));

const app = read('assets/js/pages/earnings-calendar-app.js');
ok('buildBoard all equities', app.includes('buildBoard') && app.includes('EQUITY_TICKERS.map'));
ok('dual play cards', app.includes('renderPlays') && app.includes('If it rips'));
ok('no renderActionBar', !app.includes('renderActionBar'));
ok('prefetch summaries for column', app.includes('prefetchSummaries') || app.includes('_summaries'));

ok('5 equities', EQUITY_TICKERS.length === 5);
ok('5 scenarios', Object.keys(SCENARIOS).length === 5);
ok('methodology fence', /not an Algo win rate/i.test(METHODOLOGY_FENCE));

const dataManifest = JSON.parse(read('assets/data/nav-manifest.json'));
ok(
  'tools has no Earnings link',
  !(dataManifest.toolsLinks || []).some((t) => t.href === 'earnings-calendar')
);

for (const p of Object.values(GUIDE_PAGES)) {
  ok('guide exists ' + p, exists(p));
}

const removed = [
  'spy-scalping-playbook',
  'meta-swing-earnings',
  'aapl-earnings-defined-risk'
];
for (const slug of removed) {
  ok('no factory guide ' + slug, !exists('pages/guides/' + slug + '.html'));
}

ok('CLAUDE rule 15', /Client service need first/i.test(read('CLAUDE.md')));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
