#!/usr/bin/env node
// scripts/verify-v2-pure.mjs — import the *shipped* pure module (or fallback) and run cases (incl. dir filter) twice.
// harness-sync: 2026-06-27T04:31:30Z robust-clean-tmp-import + main-serve-first + strict-and-check
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const THIS_SCRIPT_DIR = __dirname;
const TARGET_PURE = path.resolve(THIS_SCRIPT_DIR, '../assets/js/v2-pure.js');  // sibling to this verify (BCS or shipped)
const TMP_PURE = '/tmp/v2-pure-shipped-verify.mjs';

let sourcePath = TARGET_PURE;
try {
  if (fs.existsSync(TARGET_PURE)) {
    const content = fs.readFileSync(TARGET_PURE, 'utf8');
    fs.writeFileSync(TMP_PURE, content);
    sourcePath = TMP_PURE;
    console.log('verify-v2-pure: copied target pure to clean /tmp for import (avoids %2F specifier)');
  }
} catch (e) { console.log('pure copy note', e.message); }
console.log('verify-v2-pure loading from (clean tmp or target):', sourcePath);

const V2 = await import('file://' + sourcePath);

const sample = [{stock:"AAPL",contract_type:"CALL",status:"open"},{stock:"SPY",contract_type:"PUT",status:"closed"}];
const getT = r => r.stock;

function runOnce(label) {
  let pass = true;
  function check(name, cond) { if (!cond) { console.error('FAIL', label, name); pass=false; } else { console.log('PASS', label, name); } }

  const v = V2.normalizeView('signals'); check('normalizeView', v === 'signals');
  const d = V2.dispatchView('journal'); check('dispatchView', d.activeView === 'journal');
  const t = V2.terminalCommand('filter dir long', {activeView:'command', sigFilters:{type:'all',status:'all',dir:'all'}});
  check('terminal dir', /dir/.test(t._lastCmd || ''));
  const s = V2.scopeWithFilters(sample, getT, 'ALL', '', t.sigFilters || {dir:'long'});
  check('scope dir', Array.isArray(s));
  const c = V2.calcRiskExposure(10000,1,2.5); check('calc', typeof c.contracts === 'number');
  const j = V2.computeJournalStats([{pnl:10,status:'closed'},{pnl:-1,status:'closed'}]); check('journal', j.winRate === 50);
  return pass;
}

const p1 = runOnce('run1');
const p2 = runOnce('run2');
if (!p1 || !p2) process.exit(1);
console.log('verify-v2-pure PASS (twice)');
process.exit(0);
