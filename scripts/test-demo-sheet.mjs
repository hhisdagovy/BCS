// The demo sheet replaced the demo page on December 18th, 2026. This
// guard keeps it that way: the page and its mirror are gone outright,
// nothing links at the old URL, and the
// December 17th freeze hotfix lines stay in the modal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const CAL = 'https://calendly.com/bluechipsignals/30min';

test('no tracked page links at the removed demo page', () => {
  const files = execFileSync('git', ['ls-files', '*.html'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter(Boolean);
  const offenders = files.filter(f => /href="[^"]*book-demo/.test(read(f)));
  assert.deepEqual(offenders, []);
  // Every demo control points at Calendly, so the link still books
  // when the modal script never runs.
  const withDemo = files.filter(f => read(f).includes(`href="${CAL}"`));
  assert.ok(withDemo.length > 250, `expected the footer demo link everywhere, saw ${withDemo.length}`);
});

test('the page, its mirror, and its sitemap entry are gone', () => {
  assert.ok(!fs.existsSync(path.join(root, 'book-demo.html')));
  assert.ok(!fs.existsSync(path.join(root, 'book-demo/index.html')));
  assert.ok(!read('sitemap.xml').includes('book-demo'), 'sitemap drops the page');
  assert.ok(!read('robots.txt').includes('book-demo'));
});

test('the modal keeps the sheet, the fallback, and the freeze hotfix', () => {
  const js = read('assets/js/calendly-modal.js');
  assert.ok(js.includes('.bcs-cal[hidden]{display:none}'));
  assert.ok(js.includes('.bcs-cal:not(.open){pointer-events:none}'));
  assert.ok(js.includes('Open it directly'), 'sheet keeps its direct link');
  assert.ok(js.includes('calendly.com/bluechipsignals'), 'listener catches Calendly links');
  assert.ok(!js.includes('mountInline'), 'inline page mount is gone');
  assert.ok(!js.includes('[data-bcs-demo]'), 'inline page mount is gone');
  assert.ok(!/book-demo\(/.test(js), 'no listener pattern for the dead URL');
});
