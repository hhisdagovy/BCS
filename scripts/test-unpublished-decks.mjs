// The fundraising deck came off the public site on December 18th, 2026.
// There is no raise running, so the deck has no business on a public URL,
// but the source stays in pitch-decks/ for a real raise later and the deck
// guards in test-sales-deck.mjs still scan it there. This test runs after
// the Pages artifact builds in CI, so it checks the artifact itself, not
// the copy rules: the fundraising HTML and PDF are absent, the sales and
// inside-the-algo decks still ship, and nothing public points at the old
// URLs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, '_site');
const HIDDEN = [
  'pitch-decks/bcs-fundraising-deck.html',
  'pitch-decks/bcs-fundraising-deck.pdf',
];
const PUBLIC = [
  'pitch-decks/bcs-sales-deck.html',
  'pitch-decks/bcs-sales-deck.pdf',
  'pitch-decks/bcs-inside-the-algo.html',
  'pitch-decks/bcs-inside-the-algo.pdf',
];

test('the fundraising source stays in the repo', () => {
  for (const f of HIDDEN) {
    assert.ok(fs.existsSync(path.join(root, f)), `${f} kept for a real raise`);
  }
});

test('the fundraising deck is not in the Pages artifact', () => {
  assert.ok(fs.existsSync(site), '_site built before this test runs');
  for (const f of HIDDEN) {
    assert.ok(!fs.existsSync(path.join(site, f)), `${f} stays off bcs.ad`);
  }
  const shipped = fs.readdirSync(path.join(site, 'pitch-decks'));
  assert.ok(!shipped.some((f) => /fundrais/i.test(f)),
    `no fundraising file under another name, saw ${shipped.join(', ')}`);
});

test('the sales and inside-the-algo decks still ship', () => {
  for (const f of PUBLIC) {
    assert.ok(fs.existsSync(path.join(site, f)), `${f} still public`);
  }
});

test('nothing public points at the fundraising deck', () => {
  const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  assert.ok(!/fundrais/i.test(sitemap), 'sitemap carries no fundraising entry');
  const pages = execFileSync('git', ['ls-files', '*.html', '*.js', '*.mjs', '*.json', '*.xml'],
    { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
    .filter((f) => !f.startsWith('pitch-decks/') && !f.startsWith('scripts/')
      && !f.startsWith('.claude/'));
  const offenders = pages.filter((f) =>
    fs.readFileSync(path.join(root, f), 'utf8').includes('bcs-fundraising'));
  assert.deepEqual(offenders, [], 'no page or script links the hidden deck');
});
