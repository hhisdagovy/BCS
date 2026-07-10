// Structural + field-desk design checks for AAPL guide pages.
// Drives the real shipped HTML under pages/guides/aapl-*.html and shared CSS.
//
//   node scripts/test-aapl-guides-surface.mjs

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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

const GUIDES = [
  {
    file: 'pages/guides/aapl-options-volume.html',
    titleNeedle: 'Options',
    deskMarks: ['agd-tape', 'agd-workstation', 'analyze-flow-btn', 'agd-ribbon']
  },
  {
    file: 'pages/guides/aapl-orderly-pullbacks.html',
    titleNeedle: 'Pullback',
    deskMarks: ['agd-ladder', 'agd-ticket', 'agd-pattern-list', 'pullback-ticket']
  },
  {
    file: 'pages/guides/aapl-product-cycles.html',
    titleNeedle: 'Product Cycle',
    deskMarks: ['agd-seasons', 'phase-detector', 'detector-question-container', 'restart-detector']
  }
];

const SHELL = [
  'signal-style.css',
  'guide-style.css',
  'aapl-guide-desk.css',
  'nav-placeholder',
  'data-nav-type',
  'nav-component.js',
  'footer-component.js',
  'guide-nav.js',
  "requirePlan('ticker', 'AAPL'",
  'guide-hero',
  'guide-title',
  'content-section',
  'agd-desk'
];

const AI_PREMIUM = [
  /pulse-glow/,
  /@keyframes\s+pulse-glow/,
  /linear-gradient\(\s*135deg/i,
  /box-shadow:\s*0\s+0\s+\d+px/i,
  /onmouseover\s*=\s*"[^"]*translateY\(-5px\)/i
];

console.log('AAPL field desk surface\n');

ok('shared desk CSS', exists('assets/css/pages/aapl-guide-desk.css'));
const deskCss = read('assets/css/pages/aapl-guide-desk.css');
ok('desk has tape', deskCss.includes('.agd-tape'));
ok('desk has ladder', deskCss.includes('.agd-ladder'));
ok('desk has ticket', deskCss.includes('.agd-ticket'));
ok('desk has spine', deskCss.includes('.agd-spine'));
ok('desk no pulse-glow rule', !/pulse-glow\s*\{|@keyframes\s+pulse-glow/.test(deskCss));

const listed = fs
  .readdirSync(path.join(root, 'pages/guides'))
  .filter((n) => n.startsWith('aapl-') && n.endsWith('.html'))
  .sort();
ok('exactly 3 aapl-*.html guides', listed.length === 3);
ok(
  'expected filenames',
  listed.join(',') ===
    'aapl-options-volume.html,aapl-orderly-pullbacks.html,aapl-product-cycles.html'
);

for (const g of GUIDES) {
  console.log(g.file);
  ok(g.file + ' exists', exists(g.file));
  const html = read(g.file);

  for (const needle of SHELL) {
    ok(g.file + ' shell:' + needle, html.includes(needle));
  }

  ok(g.file + ' back to AAPL signal', /aapl-signal/i.test(html));
  ok(g.file + ' title topic', html.includes(g.titleNeedle));
  const sections = (html.match(/class="content-section"/g) || []).length;
  ok(g.file + ' multi-section body (' + sections + ')', sections >= 3);
  ok(
    g.file + ' risk/disclaimer notice',
    /alert-box|Critical|Risk|Invalidation|Disclaimer/i.test(html)
  );

  for (const mark of g.deskMarks) {
    ok(g.file + ' desk:' + mark, html.includes(mark));
  }

  for (const re of AI_PREMIUM) {
    ok(g.file + ' no AI-premium ' + re.source, !re.test(html));
  }
}

// Widget entry points still present
ok('options scorer function wired', read(GUIDES[0].file).includes('analyze-flow-btn'));
ok('pullbacks ticket rows', read(GUIDES[1].file).includes('agd-ticket-row'));
ok('product detector results', read(GUIDES[2].file).includes('detector-results-container'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
