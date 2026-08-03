// Compare track-record.html methodology pills vs DEFAULT_ASSUMPTIONS ranges.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DEFAULT_ASSUMPTIONS } from '../assets/js/bcs-replay.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'track-record.html'), 'utf8');
const out = process.argv[2] || join(root, 'scripts', '.audit-scratch', 'methodology-check.txt');
mkdirSync(dirname(out), { recursive: true });

const pillRe = /tr-fn-pill-name">([^<]+)<\/span><span class="tr-fn-pill-val">([^<]+)<\/span>/g;
const pills = {};
let m;
while ((m = pillRe.exec(html)) !== null) pills[m[1]] = m[2];

const ranges = {
  TP1: DEFAULT_ASSUMPTIONS.tp1,
  TP2: DEFAULT_ASSUMPTIONS.tp2,
  TP3: DEFAULT_ASSUMPTIONS.tp3,
  Stop: DEFAULT_ASSUMPTIONS.hardLoss,
};

function enginePctRange([lo, hi]) {
  return [Math.round(lo * 100), Math.round(hi * 100)].sort((a, b) => a - b);
}

function parseDisplayedPct(displayed) {
  const norm = displayed.replace(/\u2212/g, '-').replace(/%/g, '');
  const nums = [...norm.matchAll(/-?\d+/g)].map((x) => Number(x[0]));
  return nums.length >= 2 ? nums.sort((a, b) => a - b) : null;
}

const lines = [
  'Methodology pill vs DEFAULT_ASSUMPTIONS comparison',
  '================================================',
  '',
];

let allMatch = true;
for (const [name, range] of Object.entries(ranges)) {
  const engine = enginePctRange(range);
  const displayed = pills[name] || '(missing)';
  const parsed = parseDisplayedPct(displayed);
  const ok = parsed != null && parsed[0] === engine[0] && parsed[1] === engine[1];
  if (!ok) allMatch = false;
  lines.push(`${name}:`);
  lines.push(`  displayed:  ${displayed}`);
  lines.push(`  engine:     ${engine[0]}% to ${engine[1]}%`);
  lines.push(`  match:      ${ok ? 'YES' : 'NO'}`);
  lines.push('');
}

const hasDecayCopy = /time-decay adjustment|theta drag/i.test(html);
const hasPricingLabel = /Potential Return/i.test(html) && /BS repriced|Black-Scholes/i.test(html);
lines.push(`Deck label mentions repricing model: ${hasPricingLabel ? 'YES' : 'NO'}`);
lines.push(`Footnote discloses time-decay/theta drag: ${hasDecayCopy ? 'YES' : 'NO'}`);
lines.push('');
lines.push(`Overall pills aligned with engine: ${allMatch ? 'YES' : 'NO'}`);

const text = lines.join('\n');
writeFileSync(out, text);
console.log(text);
process.exit(allMatch && hasDecayCopy && hasPricingLabel ? 0 : 1);
