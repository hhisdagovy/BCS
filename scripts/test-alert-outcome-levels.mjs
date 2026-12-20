// The alert detail's stop and targets, December 19th, 2026. The
// check used to live inside the number, so a reached target pushed
// its own value out of line, and the compact row never carried the
// stop outcome at all. These tests pin the real flag logic for
// every outcome the data records, plus the wiring that carries it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(read('assets/js/backend-signals-dots.js'), sandbox);
const flags = sandbox.window.BCSProgressDots.progressFlags;
// getStatusMeta in backend-signals.js maps a closed trade whose
// reason names a stop or a failed continuation to 'stopped'; the
// cases below pass the dataStatus that mapping produces.
const meta = dataStatus => ({ dataStatus });

test('TP3 final target reaches all three and never fires the stop', () => {
    const f = flags({ status: 'Closed', exit_reason: 'TP3 Final Target',
        tp1_at: 'x', tp2_at: 'x', closed_at: 'x' }, meta('closed'));
    assert.deepEqual([f.tp1Done, f.tp2Done, f.tp3Done, f.stopDone], [true, true, true, false]);
});
test('an initial stop with no target reached fires only the stop', () => {
    const f = flags({ status: 'Closed', exit_reason: 'Initial Stop Hit', closed_at: 'x' }, meta('stopped'));
    assert.deepEqual([f.tp1Done, f.tp2Done, f.tp3Done, f.stopDone], [false, false, false, true]);
});
test('TP1 then a trailing stop keeps both, because both happened', () => {
    const f = flags({ status: 'Closed', exit_reason: 'Trailing Stop Hit', tp1_at: 'x', closed_at: 'x' }, meta('stopped'));
    assert.deepEqual([f.tp1Done, f.tp2Done, f.tp3Done, f.stopDone], [true, false, false, true]);
});
test('a time close earns no stop and no final target', () => {
    for (const reason of ['Thursday Force Close', 'SPY End Of Day Close']) {
        const f = flags({ status: 'Closed', exit_reason: reason, tp1_at: 'x', tp2_at: 'x', closed_at: 'x' }, meta('closed'));
        assert.deepEqual([f.tp1Done, f.tp2Done, f.tp3Done, f.stopDone], [true, true, false, false], reason);
    }
});
test('an open trade earns nothing it has not reached', () => {
    const fresh = flags({ status: 'Open' }, meta('open'));
    assert.deepEqual([fresh.tp1Done, fresh.tp2Done, fresh.tp3Done, fresh.stopDone], [false, false, false, false]);
    const partial = flags({ status: 'TP1 Hit', tp1_at: 'x' }, meta('tp1'));
    assert.deepEqual([partial.tp1Done, partial.tp2Done, partial.tp3Done, partial.stopDone], [true, false, false, false]);
});
test('the compact row carries the stop outcome and the mark leaves the number', () => {
    assert.match(read('assets/js/backend-signals.js'), /hit: !!flags\?\.stopDone/);
    const workspace = read('assets/js/pages/dashboard-workspace.mjs');
    assert.doesNotMatch(workspace, /hit\?' ✓'/, 'no check inside a number');
    assert.match(workspace, /outcomeMark\(finalHit&&!stopHit\?'cross':null\)/);
    assert.match(workspace, /outcomeMark\(hit\?'check':null\)/);
    // Planned levels stay planned; nothing here recomputes a level.
    assert.match(read('assets/js/backend-signals.js'), /Planned levels, always/);
});
test('every column reserves its mark row, filled or not', () => {
    const css = read('assets/css/pages/dashboard-glass.css');
    assert.match(css, /\.dd-alert-target \{\s*grid-template-rows:14px 20px 16px;/);
    assert.match(css, /\.dd-alert-stop\[data-hit="true"\] b \{ color:var\(--dd-down\); \}/);
    assert.match(css, /\.dd-alert-target\[data-hit="false"\] b \{ color:var\(--dd-text\); \}/);
});
