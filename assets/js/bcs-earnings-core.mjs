// Blue Chip Signals — earnings calendar core (pure functions).
//
// Used by earnings-calendar-app.js and unit-tested by scripts/test-earnings-core.mjs.
// No DOM, no fetch, no globals.
//
// Methodology (fenced): "1-session move" =
//   (close of first session on/after the earnings date − prior session close)
//   / prior session close.
// Past performance is not a guarantee of future results. Stats are historical
// event-study context, not Algo win rates and not option P/L.

export const EQUITY_TICKERS = ['AAPL', 'AMZN', 'META', 'NVDA', 'TSLA'];

/** Client-facing names for the desk UI. */
export const TICKER_NAMES = {
  AAPL: 'Apple',
  AMZN: 'Amazon',
  META: 'Meta',
  NVDA: 'NVIDIA',
  TSLA: 'Tesla',
  SPY: 'S&P 500 ETF'
};

export const SIGNAL_PAGES = {
  AAPL: 'pages/signals/aapl-signal.html',
  AMZN: 'pages/signals/amzn-signal.html',
  META: 'pages/signals/meta-signal.html',
  NVDA: 'pages/signals/nvda-signal.html',
  TSLA: 'pages/signals/tsla-signal.html',
  SPY: 'pages/signals/spy-signal.html'
};

export const GUIDE_PAGES = {
  AAPL: 'pages/guides/aapl-product-cycles.html',
  AMZN: 'pages/guides/amzn-aws-news.html',
  META: 'pages/guides/meta-earnings-trading.html',
  NVDA: 'pages/guides/nvda-earnings-history.html',
  TSLA: 'pages/guides/tsla-delivery-production.html',
  SPY: 'pages/guides/spy-economic-data.html'
};

/** BCS-shaped playbooks: educational scenarios, not live Algo signals. */
export const SCENARIOS = {
  AAPL: {
    focus: 'iPhone cycle, services, and China demand around the print.',
    bullish: {
      title: 'Bullish defined-risk continuation',
      thesis: 'Beat + guidance raise with services growth intact. Look for a gap-hold above prior resistance, then a pullback entry that still respects the post-earnings open range.',
      setup: 'Wait for first 30–60 minutes of discovery. Long only if price holds above the opening range high on rising volume. Prefer defined-risk calls or a stock plan with a hard stop under the range low.',
      invalidation: 'Reclaim fails and price closes back through the pre-earnings close on the reaction session.',
      riskNote: 'AAPL can gap and reverse on mixed China commentary even after a beat.'
    },
    bearish: {
      title: 'Bearish gap-fill / guidance miss',
      thesis: 'Miss or soft guide with multiple compression. Fade a failed breakout of the opening range if the reaction session cannot hold VWAP.',
      setup: 'Short only after a clear failed reclaim of the gap midpoint. Prefer defined-risk puts. Size for wider post-earnings ranges than normal swing stops.',
      invalidation: 'Price accepts above the opening range high into the close.',
      riskNote: 'Short squeezes are common when the miss is already priced into IV.'
    }
  },
  AMZN: {
    focus: 'AWS growth, retail margins, and ad/Prime catalysts.',
    bullish: {
      title: 'Bullish AWS acceleration',
      thesis: 'AWS re-acceleration or margin expansion. Buy strength after the print only if the stock holds the gap and reclaims pre-earnings resistance.',
      setup: 'Long continuation if reaction session closes in the top third of the day range. Planner entry at retest of gap midpoint; stop under session low.',
      invalidation: 'Full gap fill within the first two sessions with no bounce structure.',
      riskNote: 'Retail softness can offset AWS beats. Read the full guide narrative, not the headline alone.'
    },
    bearish: {
      title: 'Bearish AWS deceleration',
      thesis: 'AWS slowdown or heavy capex without growth payoff. Sell rips into the first resistance after a gap-down that holds below VWAP.',
      setup: 'Defined-risk short on failed retests of the pre-earnings close. Avoid naked overnight size into the following session.',
      invalidation: 'Two closes back above the pre-earnings close.',
      riskNote: 'AMZN gaps can be violent; use smaller size than a normal swing.'
    }
  },
  META: {
    focus: 'Ad revenue, user metrics, and AI capex commentary.',
    bullish: {
      title: 'Bullish gap-and-go',
      thesis: 'Clean beat with strong ad growth and constructive AI spend narrative. Trade the hold above the pre-market high after the open.',
      setup: 'Long on break of pre-market high with volume confirmation. Targets: next weekly resistance, then measured move from the gap size. Stop under gap support.',
      invalidation: 'Loss of gap support on a closing basis the same day.',
      riskNote: 'META has large historical post-earnings ranges. Size for 2–3× normal ATR.'
    },
    bearish: {
      title: 'Bearish gap-fill',
      thesis: 'Mixed print or guidance concern. Fade when price fails to hold the opening range and starts filling the gap.',
      setup: 'Short toward the pre-earnings close only after a lower-high structure forms. Defined risk above the session high.',
      invalidation: 'Reclaim of opening range high with volume.',
      riskNote: 'Do not short a strong gap-up solely because “it is extended.” Wait for structure.'
    }
  },
  NVDA: {
    focus: 'Data-center demand, guidance, and AI peer confirmation.',
    bullish: {
      title: 'Bullish guidance momentum',
      thesis: 'Guide raise with data-center strength. Join strength after the first pullback that holds above the post-earnings VWAP.',
      setup: 'Long pullback to VWAP/opening range mid with stop under the reaction-session low. Scale partials into prior swing highs.',
      invalidation: 'Close back below the pre-earnings close within two sessions.',
      riskNote: 'NVDA can gap beyond stops. Prefer options with defined risk or half-size stock.'
    },
    bearish: {
      title: 'Bearish guidance de-rate',
      thesis: 'In-line print with soft guide or competitive scare. Sell failed retests of the gap edge.',
      setup: 'Short only after acceptance below the opening range. Target prior support / gap fill. Hard time stop if no follow-through by the next open.',
      invalidation: 'Two consecutive closes back inside the gap.',
      riskNote: 'Shorting NVDA into AI narrative strength has been costly. Wait for confirmation.'
    }
  },
  TSLA: {
    focus: 'Deliveries already out; earnings = margins, energy, and guidance tone.',
    bullish: {
      title: 'Bullish margin / guidance surprise',
      thesis: 'Better margins or constructive robotaxi/energy narrative. Buy a hold above the opening range after delivery numbers already set the table.',
      setup: 'Long only if the reaction session holds the pre-earnings close. Use wider stops; TSLA overnight gaps are the main risk.',
      invalidation: 'Close below the reaction-session low the next day.',
      riskNote: 'Next-day continuation fails are common on TSLA swings. Prefer same-day management unless hedged.'
    },
    bearish: {
      title: 'Bearish margin compression',
      thesis: 'Margin miss or cautious guide after soft deliveries. Fade rips into VWAP when the gap-down holds.',
      setup: 'Defined-risk short on failed VWAP reclaim. Reduce overnight size. Align with the overnight-gap risk guide.',
      invalidation: 'Full recovery through the pre-earnings close on volume.',
      riskNote: 'TSLA short squeezes are frequent around headlines. Cap loss per trade in advance.'
    }
  }
};

export const METHODOLOGY_FENCE =
  'Historical context uses a 1-session underlying move: (first session close on or after the earnings date − prior session close) ÷ prior session close. ' +
  'Sample is the last N prints we can pair with daily bars. This is not an Algo win rate, not option P/L, and not a prediction. Past prints do not guarantee future results.';

export const SPY_NOTE =
  'SPY is an ETF with no company earnings print. Use the macro calendar (CPI, FOMC, payrolls) and the SPY macro guide instead of an earnings scenario card.';

/** @param {string} dateStr YYYY-MM-DD — whole-calendar-day delta in local time. */
export function daysUntil(dateStr, now = new Date()) {
  const ref = new Date(now);
  const y = ref.getFullYear();
  const m = String(ref.getMonth() + 1).padStart(2, '0');
  const d = String(ref.getDate()).padStart(2, '0');
  const today = y + '-' + m + '-' + d;
  // Anchor both at local noon so DST edges never produce a 0.5-day round-up.
  const t0 = new Date(today + 'T12:00:00').getTime();
  const t1 = new Date(dateStr + 'T12:00:00').getTime();
  return Math.round((t1 - t0) / 86400000);
}

/** @param {number} days */
export function urgencyFromDays(days) {
  if (days < 0) return 'past';
  if (days === 0) return 'today';
  if (days <= 7) return 'imminent';
  if (days <= 14) return 'near';
  return 'upcoming';
}

/**
 * Map daily bars to { 'YYYY-MM-DD': { o,h,l,c,t } }.
 * Accepts Polygon-style results or already-normalized bars with `date` + `close`.
 */
export function indexDailyBars(bars) {
  const map = Object.create(null);
  if (!Array.isArray(bars)) return map;
  for (const b of bars) {
    let date;
    if (b.date) date = String(b.date).slice(0, 10);
    else if (b.t != null) date = new Date(b.t).toISOString().slice(0, 10);
    else if (b.time && typeof b.time === 'string') date = b.time.slice(0, 10);
    else continue;
    const close = Number(b.c != null ? b.c : b.close);
    if (!Number.isFinite(close)) continue;
    map[date] = {
      date,
      o: Number(b.o != null ? b.o : b.open),
      h: Number(b.h != null ? b.h : b.high),
      l: Number(b.l != null ? b.l : b.low),
      c: close,
      t: b.t != null ? b.t : Date.parse(date + 'T16:00:00Z')
    };
  }
  return map;
}

/** Sorted list of trading dates present in the bar index. */
export function sortedDates(barIndex) {
  return Object.keys(barIndex).sort();
}

/**
 * First session on or after eventDate that exists in barIndex.
 * @returns {string|null} date key
 */
export function reactionSessionDate(barIndex, eventDate) {
  const dates = sortedDates(barIndex);
  for (let i = 0; i < dates.length; i++) {
    if (dates[i] >= eventDate) return dates[i];
  }
  return null;
}

/** Prior session before reactionDate. */
export function priorSessionDate(barIndex, reactionDate) {
  const dates = sortedDates(barIndex);
  let prev = null;
  for (let i = 0; i < dates.length; i++) {
    if (dates[i] >= reactionDate) return prev;
    prev = dates[i];
  }
  return prev;
}

/**
 * 1-session underlying move around an earnings date.
 * @returns {{ eventDate: string, reactionDate: string, priorDate: string, priorClose: number, reactionClose: number, movePct: number } | null}
 */
export function computeOneSessionMove(barIndex, eventDate) {
  if (!eventDate || !barIndex) return null;
  const reactionDate = reactionSessionDate(barIndex, eventDate);
  if (!reactionDate) return null;
  const priorDate = priorSessionDate(barIndex, reactionDate);
  if (!priorDate) return null;
  const priorClose = barIndex[priorDate].c;
  const reactionClose = barIndex[reactionDate].c;
  if (!(priorClose > 0) || !Number.isFinite(reactionClose)) return null;
  const movePct = ((reactionClose - priorClose) / priorClose) * 100;
  return {
    eventDate,
    reactionDate,
    priorDate,
    priorClose,
    reactionClose,
    movePct
  };
}

/**
 * @param {Array<{ movePct: number }|number>} moves
 */
export function summarizeMoves(moves) {
  const vals = (moves || [])
    .map((m) => (typeof m === 'number' ? m : m && m.movePct))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  const n = vals.length;
  if (n === 0) {
    return {
      n: 0,
      mean: null,
      median: null,
      absMedian: null,
      pctPositive: null,
      pctNegative: null,
      min: null,
      max: null
    };
  }
  const sum = vals.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const mid = Math.floor(n / 2);
  const median = n % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
  const absSorted = vals.map(Math.abs).sort((a, b) => a - b);
  const absMid = Math.floor(absSorted.length / 2);
  const absMedian =
    absSorted.length % 2
      ? absSorted[absMid]
      : (absSorted[absMid - 1] + absSorted[absMid]) / 2;
  const pos = vals.filter((v) => v > 0).length;
  const neg = vals.filter((v) => v < 0).length;
  return {
    n,
    mean,
    median,
    absMedian,
    pctPositive: (pos / n) * 100,
    pctNegative: (neg / n) * 100,
    min: vals[0],
    max: vals[n - 1]
  };
}

/** Build event-study rows for a list of earnings date strings. */
export function buildEventStudy(barIndex, eventDates) {
  const rows = [];
  for (const d of eventDates || []) {
    const row = computeOneSessionMove(barIndex, d);
    if (row) rows.push(row);
  }
  return {
    rows,
    summary: summarizeMoves(rows)
  };
}

export function formatPct(n, digits = 1) {
  if (n == null || !Number.isFinite(n)) return '—';
  const sign = n > 0 ? '+' : '';
  return sign + n.toFixed(digits) + '%';
}

export function plannerHref(ticker, direction) {
  const dir = direction === 'Short' || direction === 'bearish' ? 'Short' : 'Long';
  return (
    'trade-planner.html?from_signal=1&ticker=' +
    encodeURIComponent(ticker) +
    '&direction=' +
    encodeURIComponent(dir)
  );
}

export function getScenario(ticker) {
  return SCENARIOS[ticker] || null;
}

/**
 * Client-facing posture into the print — what a busy member should do with risk.
 * Not a signal. Educational sizing discipline only.
 * @param {number} days
 * @returns {{ id: string, label: string, summary: string, steps: string[] }}
 */
export function postureForDays(days) {
  if (days == null || !Number.isFinite(days) || days < 0) {
    return {
      id: 'unknown',
      label: 'Date pending',
      summary: 'Next print date is not confirmed yet. Keep normal risk until it is.',
      steps: [
        'Watch the desk for an updated date',
        'Do not size up solely because “earnings season” is near',
        'Use the signal channel for live Algo context'
      ]
    };
  }
  if (days === 0) {
    return {
      id: 'print-day',
      label: 'Print day',
      summary: 'Binary day. Decide hold vs flatten before the open, not after the print.',
      steps: [
        'Write max loss in dollars before the open',
        'If undefined risk overnight, cut size or flatten',
        'Trade the reaction only after structure forms — not the first tick'
      ]
    };
  }
  if (days <= 2) {
    return {
      id: 'final-48h',
      label: 'Final 48 hours',
      summary: 'Last window to clean exposure. Treat this like a planned risk event.',
      steps: [
        'Review open size on this name vs account risk',
        'Prefer defined-risk structures if you stay on',
        'Lock a written plan in the planner before the print'
      ]
    };
  }
  if (days <= 7) {
    return {
      id: 'this-week',
      label: 'This week',
      summary: 'Catalyst is inside the week. Size and overnight risk matter more than new ideas.',
      steps: [
        'Mark the date on your calendar and quiet hours',
        'Avoid stacking correlated risk into the same print',
        'Skim the if-rip / if-dump cards so you are not improvising live'
      ]
    };
  }
  if (days <= 14) {
    return {
      id: 'two-weeks',
      label: 'Inside two weeks',
      summary: 'On the radar. No heroics required — just awareness and clean books.',
      steps: [
        'Note the date next to any open plan on this name',
        'Check whether your stop still makes sense into a gap',
        'Revisit when the desk flips this name to “this week”'
      ]
    };
  }
  return {
    id: 'watch',
    label: 'On watch',
    summary: 'Print is still out on the horizon. Normal process; no special event sizing yet.',
    steps: [
      'Keep following the Algo and your usual plan',
      'No need to force a pre-earnings trade',
      'Return here when the countdown enters two weeks'
    ]
  };
}

/**
 * Plain-language summary of historical reaction sessions for members.
 * @param {{ n: number, median: number|null, absMedian: number|null, pctPositive: number|null }} summary
 */
export function historyPlainEnglish(summary) {
  if (!summary || !summary.n) {
    return 'Not enough past prints paired with price history yet. Treat size carefully until we have a sample.';
  }
  const n = summary.n;
  const upN =
    summary.pctPositive != null ? Math.round((summary.pctPositive / 100) * n) : null;
  const med = summary.median;
  const range = summary.absMedian;
  const dir =
    med == null
      ? ''
      : med > 0.15
        ? ' tended to finish higher'
        : med < -0.15
          ? ' tended to finish lower'
          : ' were mixed with no strong side';
  const upBit =
    upN != null ? `About ${upN} of the last ${n} reaction days closed higher.` : '';
  const medBit =
    med != null
      ? ` Typical day-after move around ${formatPct(med)} (median).`
      : '';
  const rangeBit =
    range != null
      ? ` Typical absolute range about ${formatPct(range).replace('+', '')}.`
      : '';
  return (
    `Looking at the last ${n} prints, reaction sessions${dir}. ` + upBit + medBit + rangeBit +
    ' Underlying stock only — not option P/L and not a forecast.'
  );
}

/**
 * Pick next upcoming date map → sorted list of { ticker, date, days, urgency, name, posture }.
 * @param {Record<string,string>} earningsMap
 */
export function upcomingList(earningsMap, now = new Date()) {
  return Object.entries(earningsMap || {})
    .map(([ticker, date]) => {
      const days = daysUntil(date, now);
      return {
        ticker,
        name: TICKER_NAMES[ticker] || ticker,
        date,
        days,
        urgency: urgencyFromDays(days),
        posture: postureForDays(days)
      };
    })
    .filter((e) => e.days >= 0)
    .sort((a, b) => a.days - b.days || a.ticker.localeCompare(b.ticker));
}

/** Build a simple 14-day rail of day buckets with optional events. */
export function buildTimelineRail(items, now = new Date(), days = 14) {
  const byDate = Object.create(null);
  (items || []).forEach((it) => {
    if (!byDate[it.date]) byDate[it.date] = [];
    byDate[it.date].push(it);
  });
  const rail = [];
  const start = new Date(now);
  start.setHours(12, 0, 0, 0);
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const key = y + '-' + m + '-' + day;
    const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
    const dayNum = d.getDate();
    rail.push({
      date: key,
      weekday,
      dayNum,
      isToday: i === 0,
      events: byDate[key] || []
    });
  }
  return rail;
}
