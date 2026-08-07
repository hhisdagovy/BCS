// Compare track-record.html methodology pills vs the measured ranges the page runs on.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { MEASURED_ASSUMPTIONS } from '../assets/js/bcs-replay.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'track-record.html'), 'utf8');
const out = process.argv[2] || join(root, 'scripts', '.audit-scratch', 'methodology-check.txt');
mkdirSync(dirname(out), { recursive: true });

const pillRe = /tr-fn-pill-name">([^<]+)<\/span><span class="tr-fn-pill-val">([^<]+)<\/span>/g;
const pills = {};
let m;
while ((m = pillRe.exec(html)) !== null) pills[m[1]] = m[2];

// The page runs the replay on MEASURED_ASSUMPTIONS, so that is what the pills
// must agree with — DEFAULT_ASSUMPTIONS is the frozen workbook reference and is
// no longer what track-record renders. The pills are labelled "at each target",
// so they map to the target ranges (value when the target prints), not the
// bucket ranges (full-trade outcome). Stop has no target form.
const ranges = {
  TP1: MEASURED_ASSUMPTIONS.targetTp1,
  TP2: MEASURED_ASSUMPTIONS.targetTp2,
  TP3: MEASURED_ASSUMPTIONS.targetTp3,
  Stop: MEASURED_ASSUMPTIONS.hardLoss,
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
  'Methodology pill vs MEASURED_ASSUMPTIONS comparison',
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
