#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
  'signal-history.html',
  'sector-flow.html',
  'trade-planner.html',
  'trading-journal.html',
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
const sectorFlow = read('sector-flow.html');
expect(
  sectorFlow.includes('Rotation relationships are model generated estimates'),
  'sector-flow missing model-estimate disclosure'
);
expect(
  sectorFlow.includes('do not represent directly observed transfers of capital'),
  'sector-flow missing observed-transfers fence'
);

const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean)
  .filter((file) => !file.startsWith('scripts/node_modules/'));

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
