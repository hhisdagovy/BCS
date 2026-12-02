// Signal Channels AI scores: one Sov call per channel card.
//
// The overview strip is gone; each channel card carries its own AI score
// (face line on desktop, badge on the row, reasoning in the expanded
// detail), fed by assets/data/daily-predictions.json. Static checks plus
// vm checks of the pure mapper/date helpers exposed by signal-channels.js.
// Assertions use plain-string includes only, never regexes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlSrc = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');
const jsSrc = fs.readFileSync(path.join(root, 'assets/js/signal-channels.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'assets/css/signal-channels.css'), 'utf8');
const loaderSrc = fs.readFileSync(path.join(root, 'assets/js/lazy-widget-loader.js'), 'utf8');
const predJson = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/daily-predictions.json'), 'utf8'));
// Fixture: the last full file (Fri Nov 27, 20 calls). The live file is
// thesis-only in the morning (0 calls until 10 AM), so call-content tests
// pin to this fixture, not the live file.
const predFixture = JSON.parse(fs.readFileSync(path.join(root, 'scripts/fixtures/daily-predictions-2026-11-27.json'), 'utf8'));

const ALL_TWENTY = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL',
    'TSM', 'BABA', 'NFLX', 'AMD', 'QQQ', 'AVGO', 'PLTR', 'COIN', 'JPM', 'ORCL'];

test('twenty channel rows, each with a card face and a detail block', () => {
    const rows = [...htmlSrc.matchAll(/class="stock-row" data-ticker="([A-Z]+)"/g)].map((m) => m[1]);
    assert.deepEqual(rows, ALL_TWENTY, 'channel rows in order');
    for (const sym of ALL_TWENTY) {
        assert.ok(htmlSrc.includes('data-ticker="' + sym + '"'), sym + ' row missing');
    }
    assert.ok(htmlSrc.includes('assets/css/signal-channels.css?v=20261201-flat-channel-bg'), 'channels CSS not cache-busted for the flat channel background');
    assert.ok(htmlSrc.includes('assets/js/pages/dashboard.js?v=20261128-ai'), 'dashboard.js not cache-busted for the 20-channel list');
    assert.ok(htmlSrc.includes('assets/js/lazy-widget-loader.js?v=20261201-tsm-quote-stable-card'), 'lazy loader not cache-busted for the access channels script');
});

test('every AI call has a channel, every channel has an AI call', () => {
    const predSyms = predFixture.predictions.map((p) => p.symbol).sort();
    const chanSyms = [...ALL_TWENTY].sort();
    assert.deepEqual(predSyms, chanSyms, 'predictions symbols do not match the channel roster');
    assert.equal(predFixture.predictions.length, 20, 'expected 20 Sov calls');
});

test('AI reasoning reads in plain English, no rubric shorthand', () => {
    // (2026-11-28) Hamza: the detail explanation must read in plain English.
    // The score carries the number; the reasoning carries the why, in words a
    // non-trader follows. Rubric shorthand (VWAP, MFI, cap, gate, mirror, the
    // +1/-1 arithmetic) must never reach the dashboard again.
    const FORBIDDEN = ['VWAP', 'MFI', 'cap mirror', 'conf-6', 'gate', 'mirror',
        'trend-continuation', 'oversold-bounce', '+1', '-1', 'tape '];
    for (const p of predFixture.predictions) {
        assert.equal(typeof p.reasoning, 'string', p.symbol + ' has no reasoning');
        assert.ok(p.reasoning.length > 20, p.symbol + ' reasoning too short to explain the call');
        for (const token of FORBIDDEN) {
            assert.ok(!p.reasoning.includes(token),
                p.symbol + ' reasoning carries rubric shorthand: ' + token);
        }
    }
});

test('signal-channels loads the predictions file and paints all three surfaces', () => {
    assert.ok(jsSrc.includes("var PREDICTIONS_URL = 'assets/data/daily-predictions.json'"), 'predictions URL missing');
    assert.ok(loaderSrc.includes("assets/js/signal-channels.js?v=20261129-crisp-logos"), 'channels script not cache-busted in the lazy loader');
    assert.ok(jsSrc.includes('loadAiScores(panel)'), 'AI load not called from init');
    assert.ok(jsSrc.includes('paintAiScores(panel)'), 'AI paint missing');
    assert.ok(jsSrc.includes("querySelector('[data-ai-call]')"), 'face call hook not painted');
    assert.ok(jsSrc.includes("querySelector('[data-ai-badge]')"), 'row badge hook not painted');
    assert.ok(jsSrc.includes("querySelector('[data-ai-detail]')"), 'detail hook not painted');
    assert.ok(jsSrc.includes('AI score unavailable'), 'unavailable state missing');
    assert.ok(!jsSrc.includes('ov-strip'), 'overview strip code leaked into signal-channels.js');
    assert.ok(cssSrc.includes('.sc2-ai-detail-body'), 'AI detail body styles missing');
});

// --- vm behaviour: pure helpers ---

function runChannelsModule() {
    const sandbox = {
        document: {
            readyState: 'complete',
            addEventListener() {},
            querySelector: () => null,
            querySelectorAll: () => []
        },
        setInterval() {},
        setTimeout() {},
        console: console
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(jsSrc, sandbox, { filename: 'signal-channels.js' });
    return sandbox;
}

test('sc2MapAiCall rejects rows that cannot be shown honestly', () => {
    const api = runChannelsModule();
    assert.equal(typeof api.sc2MapAiCall, 'function', 'mapper not exposed');
    assert.equal(api.sc2MapAiCall({ symbol: 'SPY', direction: 'SIDEWAYS', score: 5 }), null, 'sideways direction mapped');
    assert.equal(api.sc2MapAiCall({ symbol: 'SPY', direction: 'BULL' }), null, 'missing score mapped');
    assert.equal(api.sc2MapAiCall({ symbol: 'SPY', direction: 'BULL', score: 'high' }), null, 'non-numeric score mapped');
    assert.equal(api.sc2MapAiCall({ direction: 'BULL', score: 5 }), null, 'missing symbol mapped');
    const mapped = api.sc2MapAiCall({ symbol: 'TSM', direction: 'BEAR', score: 4, horizon: '1D', reasoning: 'below VWAP' });
    assert.equal(mapped.symbol, 'TSM', 'good row did not map');
    assert.equal(mapped.direction, 'BEAR', 'good row direction did not map');
    assert.equal(mapped.score, 4, 'good row score did not map');
    assert.equal(mapped.horizon, '1D', 'good row horizon did not map');
    assert.equal(mapped.reasoning, 'below VWAP', 'good row reasoning did not map');
    assert.equal(api.sc2AiFormatDate('2026-11-27'), 'Fri Nov 27', 'date did not format');
    assert.equal(api.sc2AiFormatDate('2026-11-30'), 'Mon Nov 30', 'Monday date did not format');
});
