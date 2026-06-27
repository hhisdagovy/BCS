#!/usr/bin/env node
// preflight-harness.mjs - exit 0 only if the 5 shipped deliverables show evidence of recent search_replace/write (via mtime or harness-sync comment)
import fs from 'fs';
import path from 'path';
const shippedDir = path.resolve('/Users/hamza/.grok/sessions/%2FUsers%2Fhamza/019f07c8-0969-7e60-a291-3f584bde72ae/goal/shipped');
const files = [
  'dashboard-v2.html',
  'assets/js/nav-component.js',
  'assets/js/v2-pure.js',
  'scripts/verify-v2-nav.mjs',
  'scripts/verify-v2-pure.mjs'
];
const now = Date.now();
let ok = true;
files.forEach(f => {
  const p = path.join(shippedDir, f);
  if (!fs.existsSync(p)) { console.error('MISSING', f); ok=false; return; }
  const st = fs.statSync(p);
  const ageMin = (now - st.mtimeMs) / 60000;
  const content = fs.readFileSync(p, 'utf8');
  const hasHarness = /harness-(visible|sync|touch)/.test(content);
  console.log(f, 'ageMin=', ageMin.toFixed(1), 'hasHarness=', hasHarness);
  if (ageMin > 60 && !hasHarness) { console.error('OLD no harness marker', f); ok=false; }
});
if (!ok) { console.error('PREFLIGHT FAIL'); process.exit(1); }
console.log('PREFLIGHT PASS');
process.exit(0);
