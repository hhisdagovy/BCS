#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const failures = [];

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function expect(condition, message) {
  if (!condition) failures.push(message);
}

const trackRecord = read('track-record.html');
expect(/Published results may not match any individual member/i.test(trackRecord), 'track-record disclaimer missing fill/timing fence');
expect(/Currently-open positions are member-only/i.test(trackRecord), 'track-record disclaimer missing open-position fence');
expect(/Risk Disclaimer/i.test(trackRecord), 'track-record disclaimer missing Risk Disclaimer link text');
expect(/modeled outcome|Modeled, not measured fills/i.test(trackRecord), 'track-record missing modeled-outcome language');

const indexApp = read('assets/js/pages/index-app.js');
const trackRecordApp = read('assets/js/pages/track-record-app.js');
expect(!/const\s+FALLBACK\s*=\s*\[/.test(indexApp), 'homepage proof must not use curated fallback trades');
expect(!/KNOWN_FLOOR|Math\.max\(Number\(stats\.total_alerts\)/.test(indexApp), 'homepage total must use the live RPC value without a floor');
expect(!/KNOWN_FLOOR|Math\.max\(Number\(stats\.total_alerts\)/.test(trackRecordApp), 'track-record total must use the live RPC value without a floor');
expect(!/Signals Delivered<\/strong>\s*·\s*Since\s+[A-Z][a-z]+\s+\d{4}/.test(read('index.html')), 'homepage signal date label must not be hardcoded');
expect(!/Signals Delivered<\/strong>\s*·\s*Since\s+[A-Z][a-z]+\s+\d{4}/.test(trackRecord), 'track-record signal date label must not be hardcoded');

const memberPages = [
  'dashboard.html',
  'account.html',
  'trade-desk.html',
  'upgrade.html',
];

for (const page of memberPages) {
  const html = read(page);
  const head = html.slice(0, html.indexOf('</head>'));
  expect(head.includes('bcs-auth-pending'), `${page} missing bcs-auth-pending gate in head`);
  expect(head.includes("document.documentElement.classList.add('bcs-auth-pending')"), `${page} missing auth-pending class script`);
}

// Sector Rotation Flow: the model-estimate disclosure must stay verbatim on
// the page — rotation output must never read as observed capital transfers.
const desk = read('trade-desk.html');
for (const [file,tab,app] of [
  ['sector-flow.html','sectors','sector-flow-app.js'],
  ['dark-pool.html','activity','dark-pool-app.js'],
  ['signal-history.html','history','signal-history-app.js'],
]) {
  const redirect = read(file);
  const appSource = read('assets/js/pages/' + app);
  expect(redirect.includes('/assets/js/trade-desk-redirect.js') && redirect.includes('data-tab="' + tab + '"'),
    file + ' must redirect to its gated Trade Desk tab');
  expect(desk.includes('id="tab-' + tab + '"') && appSource.includes('evaluateMemberStateAccess'),
    file + ' replacement lost member access checks');
}
const sectorStart = desk.indexOf('id="tab-sectors"');
const sectorEnd = desk.indexOf('id="tab-history"', sectorStart);
const sectorFlow = sectorStart >= 0 && sectorEnd > sectorStart ? desk.slice(sectorStart, sectorEnd) : '';
expect(sectorFlow.length > 0, 'missing Sector Rotation workspace');
expect(
  sectorFlow.includes('Rotation relationships are model generated estimates'),
  'sector-flow missing model-estimate disclosure'
);
expect(
  sectorFlow.includes('do not represent directly observed transfers of capital'),
  'sector-flow missing observed-transfers fence'
);

// The Rotation Atlas aggregates many captures into one picture. Aggregation is
// exactly where a model estimate starts to look like a measurement, so the
// disclosure repeats on the atlas and the aggregation itself is fenced.
expect(
  (sectorFlow.match(/Rotation relationships are model generated estimates/g) || []).length >= 2,
  'sector-flow atlas must repeat the model-estimate disclosure'
);
expect(
  sectorFlow.includes('Aggregating captures across a window does not turn these estimates into measurements'),
  'sector-flow atlas missing the aggregation-is-still-modeled fence'
);

// The alert overlay puts BCS signals next to sector estimates. It must never
// read as attribution or as evidence of performance.
expect(
  sectorFlow.includes('not a claim that rotation caused the alert'),
  'sector-flow alert overlay missing the no-attribution fence'
);
expect(
  sectorFlow.includes('far too small to support a performance conclusion'),
  'sector-flow alert overlay missing the sample-size fence'
);
expect(
  !/win rate|hit rate|success rate/i.test(sectorFlow),
  'sector-flow must not present a win-rate style claim'
);

const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean)
  .filter((file) => !file.startsWith('scripts/node_modules/'))
  // A file deleted in the working tree is still tracked until the commit
  // lands, and scanning it would crash the guard instead of running it.
  .filter((file) => existsSync(join(root, file)));

const jwtLike = /eyJ[A-Za-z0-9_-]{20,}/;
const liveSecret = /\b(?:sk_live|rk_live|pk_live)_[A-Za-z0-9]{12,}/;

for (const file of tracked) {
  const text = read(file);
  if (jwtLike.test(text)) failures.push(`${file} contains a JWT-looking API key`);
  if (liveSecret.test(text)) failures.push(`${file} contains a live-looking API key`);
}

if (failures.length) {
  console.error('Legal/static guard failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Legal/static guard OK: ${memberPages.length} member pages, track-record fences, ${tracked.length} tracked files scanned.`);
