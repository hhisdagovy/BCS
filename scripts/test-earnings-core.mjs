// Unit tests for assets/js/bcs-earnings-core.mjs (real module, no mocks of the math).
//
//   node scripts/test-earnings-core.mjs

import {
  daysUntil,
  urgencyFromDays,
  indexDailyBars,
  computeOneSessionMove,
  summarizeMoves,
  buildEventStudy,
  upcomingList,
  formatPct,
  plannerHref,
  getScenario,
  postureForDays,
  historyPlainEnglish,
  buildTimelineRail,
  EQUITY_TICKERS,
  METHODOLOGY_FENCE,
  SCENARIOS
} from '../assets/js/bcs-earnings-core.mjs';

let passed = 0;
let failed = 0;

function assert(label, cond) {
  if (cond) {
    passed += 1;
  } else {
    failed += 1;
    console.log('  FAIL ' + label);
  }
}

function approx(label, got, want, tol = 1e-6) {
  const ok = Number.isFinite(got) && Math.abs(got - want) <= tol;
  if (ok) passed += 1;
  else {
    failed += 1;
    console.log(`  FAIL ${label}: got ${got}, want ${want}`);
  }
}

console.log('bcs-earnings-core\n');

// daysUntil / urgency
{
  const now = new Date('2026-07-09T15:00:00');
  assert('daysUntil same day', daysUntil('2026-07-09', now) === 0);
  assert('daysUntil +7', daysUntil('2026-07-16', now) === 7);
  assert('urgency today', urgencyFromDays(0) === 'today');
  assert('urgency imminent', urgencyFromDays(3) === 'imminent');
  assert('urgency near', urgencyFromDays(10) === 'near');
  assert('urgency upcoming', urgencyFromDays(20) === 'upcoming');
}

// index + one-session move
{
  const bars = [
    { t: Date.parse('2026-01-02T21:00:00Z'), o: 100, h: 101, l: 99, c: 100 },
    { t: Date.parse('2026-01-05T21:00:00Z'), o: 100, h: 108, l: 100, c: 106 }, // reaction Mon
    { t: Date.parse('2026-01-06T21:00:00Z'), o: 106, h: 107, l: 105, c: 105.5 }
  ];
  // event Friday after close → reaction Monday 2026-01-05
  const idx = indexDailyBars(bars);
  const move = computeOneSessionMove(idx, '2026-01-03');
  assert('move found', !!move);
  approx('movePct +6%', move.movePct, 6, 1e-9);
  assert('priorDate 2026-01-02', move.priorDate === '2026-01-02');
  assert('reactionDate 2026-01-05', move.reactionDate === '2026-01-05');
}

// summarize
{
  const s = summarizeMoves([2, -1, 4, -2, 0.5]);
  assert('n=5', s.n === 5);
  approx('median', s.median, 0.5, 1e-9);
  assert('pctPositive 60', Math.abs(s.pctPositive - 60) < 1e-9);
}

// event study
{
  const bars = [];
  // Build daily closes: event 2025-10-01 → prior 09-30 close 200, reaction 10-01 close 210 → +5%
  bars.push({ date: '2025-09-30', close: 200 });
  bars.push({ date: '2025-10-01', close: 210 });
  bars.push({ date: '2025-12-31', close: 210 });
  bars.push({ date: '2026-01-02', close: 189 }); // -10%
  const study = buildEventStudy(indexDailyBars(bars), ['2025-10-01', '2026-01-01']);
  assert('two rows', study.rows.length === 2);
  approx('first +5', study.rows[0].movePct, 5, 1e-9);
  approx('second -10', study.rows[1].movePct, -10, 1e-9);
  assert('summary n', study.summary.n === 2);
}

// upcomingList filters past
{
  const now = new Date('2026-07-09T12:00:00');
  const list = upcomingList(
    { AAPL: '2026-07-20', META: '2026-06-01', NVDA: '2026-07-09' },
    now
  );
  assert('excludes past META', list.every((x) => x.ticker !== 'META'));
  assert('includes AAPL+NVDA', list.length === 2);
  assert('NVDA first (sooner)', list[0].ticker === 'NVDA');
}

// scenarios for all equities
{
  for (const t of EQUITY_TICKERS) {
    const sc = getScenario(t);
    assert(t + ' scenario', sc && sc.bullish && sc.bearish && sc.bullish.title && sc.bearish.setup);
  }
  assert('no SPY scenario card', getScenario('SPY') == null);
  assert('SCENARIOS count 5', Object.keys(SCENARIOS).length === 5);
}

// helpers
assert('formatPct', formatPct(1.25) === '+1.3%' || formatPct(1.25) === '+1.3%');
assert('formatPct null', formatPct(null) === '—');
assert('planner long', plannerHref('AAPL', 'Long').includes('ticker=AAPL'));
assert('planner short', plannerHref('META', 'bearish').includes('direction=Short'));
assert('methodology fence non-empty', METHODOLOGY_FENCE.length > 40);
assert('methodology not algo win rate claim', !/algo win rate/i.test(METHODOLOGY_FENCE) || METHODOLOGY_FENCE.includes('not an Algo'));

// client-facing posture + plain English
{
  assert('print day posture', postureForDays(0).id === 'print-day');
  assert('final 48h', postureForDays(2).id === 'final-48h');
  assert('this week', postureForDays(5).id === 'this-week');
  assert('watch far out', postureForDays(30).id === 'watch');
  assert('posture has steps', postureForDays(1).steps.length >= 3);
  const plain = historyPlainEnglish({ n: 6, median: 1.2, absMedian: 2.1, pctPositive: 66.6 });
  assert('plain english sample', /last 6 prints/i.test(plain) && /not a forecast/i.test(plain));
  assert('plain english empty', /Not enough/i.test(historyPlainEnglish({ n: 0 })));
}

// timeline rail
{
  const now = new Date('2026-07-09T15:00:00');
  const items = upcomingList({ AAPL: '2026-07-10', NVDA: '2026-07-20' }, now);
  const rail = buildTimelineRail(items, now, 14);
  assert('rail length 14', rail.length === 14);
  assert('rail today flag', rail[0].isToday === true);
  const aaplDay = rail.find((d) => d.date === '2026-07-10');
  assert('AAPL on rail', aaplDay && aaplDay.events.some((e) => e.ticker === 'AAPL'));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
