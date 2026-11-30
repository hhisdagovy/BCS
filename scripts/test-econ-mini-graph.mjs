// Econ mini graph: dots + target line (Hamza 2026-11-30, mockup #4).
// miniGraphSvg is a pure function in assets/js/econ-engine.js: it takes a
// 12-month history [{label, yoy}] and a target, and returns the SVG.
// No network, no browser. Import the pure builder and assert on its output.
import test from 'node:test';
import assert from 'node:assert/strict';
import { miniGraphSvg, isComplete } from '../assets/js/econ-engine.js';

const hist = [
  { label: 'Nov 2025', yoy: 3.2 }, { label: 'Dec 2025', yoy: 3.3 },
  { label: 'Jan 2026', yoy: 3.4 }, { label: 'Feb 2026', yoy: 3.5 },
  { label: 'Mar 2026', yoy: 3.6 }, { label: 'Apr 2026', yoy: 3.7 },
  { label: 'May 2026', yoy: 3.8 }, { label: 'Jun 2026', yoy: 3.9 },
  { label: 'Jul 2026', yoy: 4.0 }, { label: 'Aug 2026', yoy: 4.0 },
  { label: 'Sep 2026', yoy: 4.0 }, { label: 'Oct 2026', yoy: 4.1 },
];

test('dots + target line: one dot per print, latest dot gold and larger', () => {
  const svg = miniGraphSvg(hist, 2, '2% target');
  assert.equal((svg.match(/<circle/g) || []).length, 12, 'expected 12 dots');
  assert.ok(svg.includes('r="3.6"'), 'latest dot is not enlarged');
  assert.ok(svg.includes('fill="#c9b037"'), 'latest dot is not gold');
  assert.ok(svg.includes('<title>Oct 2026: 4.1%</title>'), 'latest dot has no month/value tooltip');
  assert.ok(svg.includes('<path d="M'), 'no connecting line');
});

test('target line: dashed, at the target value, with a readable label', () => {
  const svg = miniGraphSvg(hist, 2, '2% target');
  assert.ok(svg.includes('stroke-dasharray="4 3"'), 'target line is not dashed');
  assert.ok(svg.includes('2% target'), 'target label missing');
  assert.ok(svg.includes('font-size="9"'), 'target label is the mockup tiny 8px');
  // The target (2%) sits below every print (3.2-4.1%), so its line is
  // near the bottom of the chart, below the lowest dot.
  const lines = [...svg.matchAll(/<line[^>]*y1="([\d.]+)"/g)].map(m => parseFloat(m[1]));
  const circles = [...svg.matchAll(/<circle[^>]*cy="([\d.]+)"/g)].map(m => parseFloat(m[1]));
  assert.equal(lines.length, 1, 'expected exactly one target line');
  assert.ok(lines[0] > Math.max(...circles), 'target line is not below the lowest dot');
});

test('avg target: dashed line at the history mean, labelled 12m avg', () => {
  const svg = miniGraphSvg(hist, 'avg');
  assert.ok(svg.includes('12m avg'), 'avg label missing');
  assert.ok(svg.includes('stroke-dasharray="4 3"'), 'avg line is not dashed');
});

test('no target: no dashed line, dots still render', () => {
  const svg = miniGraphSvg(hist, null);
  assert.ok(!svg.includes('stroke-dasharray'), 'a target line appeared with no target');
  assert.equal((svg.match(/<circle/g) || []).length, 12, 'dots missing');
});

test('isComplete rejects a cache entry from before the history field existed', () => {
    // Regression (2026-11-30): the v7 cache held the series IDs but no
    // history, so the graphs never rendered even after a hard refresh
    // (sessionStorage survives one). A cache entry without history must
    // not count as complete.
    const full = {
        CUUR0000SA0:    { yoy: 4.1, history: [{ label: 'Sep 2026', yoy: 3.9 }, { label: 'Oct 2026', yoy: 4.1 }] },
        CUUR0000SA0L1E: { yoy: 2.9, history: [{ label: 'Sep 2026', yoy: 2.8 }, { label: 'Oct 2026', yoy: 2.9 }] },
        WPSFD4:         { yoy: 5.0, history: [{ label: 'Sep 2026', yoy: 5.1 }, { label: 'Oct 2026', yoy: 5.0 }] },
        fed: { range: '3.75-4.00', history: [{ label: 'Sep 2026', yoy: 3.62 }, { label: 'Oct 2026', yoy: 3.88 }] },
    };
    assert.equal(isComplete(full), true, 'a complete entry with history should pass');
    const stale = JSON.parse(JSON.stringify(full));
    delete stale.CUUR0000SA0.history;
    assert.equal(isComplete(stale), false, 'a cache entry without history must not count as complete');
    const onePoint = JSON.parse(JSON.stringify(full));
    onePoint.WPSFD4.history = [{ label: 'Oct 2026', yoy: 5.0 }];
    assert.equal(isComplete(onePoint), false, 'a single history point is not enough for a graph');
    const noFedHistory = JSON.parse(JSON.stringify(full));
    delete noFedHistory.fed.history;
    assert.equal(isComplete(noFedHistory), false, 'fed without history must not count as complete');
});

test('short or empty history renders nothing', () => {
  assert.equal(miniGraphSvg([], 2), '', 'empty history should render nothing');
  assert.equal(miniGraphSvg([{ label: 'Oct 2026', yoy: 4.1 }], 2), '', 'one print cannot draw a line');
});

test('flat history does not collapse the scale', () => {
  const flat = hist.map(p => ({ ...p, yoy: 4.0 }));
  const svg = miniGraphSvg(flat, 2, '2% target');
  assert.ok(svg.includes('<circle'), 'flat history renders no dots');
  assert.ok(!svg.includes('NaN'), 'flat history produced NaN coordinates');
});
