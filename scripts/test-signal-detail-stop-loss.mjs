// Signal detail stop loss guard.
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const backend = read('assets/js/backend-signals.js');
const workspace = read('assets/js/pages/dashboard-workspace.mjs');
const css = read('assets/css/pages/dashboard-workspace.css');
let passed = 0, failed = 0;
const ok = (label, cond) => { if (cond) passed++; else { failed++; console.log('  FAIL ' + label); } };
ok('row carries stop from live then planned', backend.includes('finiteAlertNumber(s.active_stop_price)') && backend.includes('finiteAlertNumber(s.play_stop)'));
ok('closed rows never show live stop', backend.includes('const live = closed ? null'));
ok('normalizer carries active_stop_price', backend.includes('active_stop_price: row.active_stop_price'));
// (2026-12-19) This used to pin the opposite: a reached target swapped
// in the touch price, so the plan always looked exact. The level shown
// is the level that was planned, hit or not.
ok('hit targets keep the planned level', backend.includes('level:planned > 0 ? planned : null') && !backend.includes('hit && actual > 0'));
ok('detail renders Stop loss', workspace.includes("make('span','Stop loss')") && workspace.includes('dd-alert-stop'));
ok('heading covers targets and stop', workspace.includes('Stop loss and targets'));
ok('grid fits four levels', css.includes('grid-template-columns:repeat(4,minmax(0,1fr))'));
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
