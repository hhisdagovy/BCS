// Founding reviews guard: real quotes only, hidden until the first exists.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let passed = 0, failed = 0;
const ok = (label, cond) => { if (cond) passed++; else { failed++; console.log('  FAIL ' + label); } };
for (const page of ['index.html', 'pricing.html']) {
  const html = read(page);
  ok(page + ' has hidden reviews section', html.includes('data-founding-reviews hidden'));
  ok(page + ' loads reviews script', html.includes('assets/js/founding-reviews.js'));
  ok(page + ' has no Review schema', !html.includes('"@type":"Review"') && !html.includes('aggregateRating'));
  ok(page + ' has no placeholder quote', !/lorem|sample quote|placeholder quote/i.test(html));
}
const data = JSON.parse(read('assets/data/founding-reviews.json'));
ok('reviews data is an array', Array.isArray(data));
ok('every published review has permission', data.every(r => r.permission === true));
ok('every published review is complete', data.every(r => r.quote && r.name && r.channel && r.monthJoined));
const js = read('assets/js/founding-reviews.js');
ok('script requires recorded permission', js.includes('review.permission === true'));
ok('script unhides only with real quotes', js.includes('if (!real.length) return;') && js.includes('section.hidden = false;'));
ok('script renders text safely', js.includes('textContent') && !js.includes('innerHTML'));
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
