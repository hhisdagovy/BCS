// Check the macOS wheel policy with a controlled clock and no browser dependencies.
// Actual event delivery and scroll cadence need a separate check in Safari.
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const assert = require('node:assert/strict');
const script = readFileSync(require.resolve('../assets/js/pages/index.js'), 'utf8');

function homepage(vendor, touch = 0) {
    let now = 1000, pending = null;
    const handlers = {};
    const deck = { children: [], querySelector: () => null, addEventListener() {} };
    const context = {
        navigator: { vendor, platform: 'MacIntel', maxTouchPoints: touch },
        document: {
            querySelector: selector => selector === '.home-deck' ? deck : null,
            querySelectorAll: () => [], documentElement: { scrollHeight: 4000 }, body: { style: {} }
        },
        performance: { now: () => now },
        scrollY: 0, innerHeight: 900, innerWidth: 1440,
        matchMedia: () => ({ matches: true, addEventListener() {} }),
        ResizeObserver: class {},
        requestAnimationFrame(fn) { pending = fn; return 1; },
        cancelAnimationFrame() { pending = null; },
        scrollTo({top}) { this.scrollY = Math.round(top); },
        addEventListener(type, fn) { handlers[type] = fn; }
    };
    context.window = context;
    runInNewContext(script, context);
    return {
        wheel(deltaY, options = {}) {
            let intercepted = false;
            handlers.wheel?.({ deltaY, target: {}, cancelable: true,
                preventDefault() { intercepted = true; }, ...options });
            return intercepted;
        },
        advance(count) {
            const positions = [];
            while (count--) {
                now += 16;
                const fn = pending;
                pending = null;
                fn?.(now);
                positions.push(context.scrollY);
            }
            return positions;
        }
    };
}

const apple = 'Apple Computer, Inc.';
assert.equal(homepage('Google Inc.').wheel(120), false);
assert.equal(homepage(apple, 5).wheel(120), false);
const page = homepage(apple);
const positions = [];
for (const [dy, frames] of [[4.0002,2],[33.6957,2],[112.1399,1],[189.071,3],[222.7948,5],[228.2525,15]]) {
    assert(page.wheel(dy));
    positions.push(...page.advance(frames));
}
assert(Math.abs(positions.at(-1) - 790) <= 1);
assert(new Set(positions).size > 15);
assert(positions.every((y, i) => i === 0 || y >= positions[i - 1]));
page.wheel(120);
const turn = page.advance(2).at(-1);
page.wheel(-120);
assert.equal(page.advance(15).at(-1), turn - 120);
for (const options of [{ctrlKey:true}, {deltaX:10}, {cancelable:false}, {defaultPrevented:true}]) {
    assert.equal(homepage(apple).wheel(80, options), false);
}
assert.equal(page.wheel(1), false);
assert.equal(page.wheel(50), false);
console.log('Wheel cadence, reversal and native input checks passed');
