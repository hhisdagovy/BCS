/**
 * Representative editorial_briefings body shapes (mirrors ingest from main_flask.py).
 * Used by scripts/test-briefing-parser.mjs — not production data.
 */

/** Morning brief with markdown sections, bias grid, and trailing sources block */
export const morningWithBiasAndSources = `BCS Briefing (Pre-Market) — June 25, 2026

**The Open**

Futures are mixed ahead of CPI. Tech leads while energy lags on crude weakness. Breadth should improve if rates hold steady.

Macro Setup. Rates held overnight as the curve flattened. The desk is watching the 10-year for a break above 4.5%.

Per-Ticker Bias: - AAPL: Bullish — earnings momentum intact - AMZN: Neutral — range-bound into Prime Day - NVDA: Bullish — AI capex narrative firm - TSLA: Bearish — delivery concerns linger

Sources & Context
- CNBC (Jun 25) — supports futures mixed narrative — https://www.cnbc.com/2026/06/25/futures.html
- Reuters (Jun 25) — supports CPI focus — https://www.reuters.com/markets/us/`;

/** Post-market with generic bullets and markdown link */
export const postmarketBullets = `BCS Briefing (Post-Market) — June 25, 2026

**The Close**

Indexes finished higher. See [CNBC recap](https://www.cnbc.com/close/) for session stats.

- Tech led gains on chip strength
- Energy lagged on crude weakness
- Breadth improved into the close`;

/** Minimal row — prose only, no sources or bias */
export const minimalProse = `BCS Briefing (Pre-Market) — June 20, 2026

Markets are quiet ahead of the holiday. Volume is light and ranges are tight.`;

/** Legacy HTML body (staff-authored) */
export const legacyHtml = '<p>Legacy <strong>HTML</strong> briefing with <a href="https://example.com">link</a>.</p>';

/** Full editorial_briefings record for render() integration */
export const sampleRecord = {
  slug: 'bcs-morning-2026-06-25',
  edition: 'morning',
  issue_no: 42,
  title: 'Tech Leads Pre-Market; CPI on Deck',
  dek: 'Futures are mixed as traders position ahead of inflation data.',
  body: morningWithBiasAndSources,
  tickers: ['AAPL', 'AMZN', 'NVDA', 'TSLA'],
  read_minutes: 4,
  published_at: '2026-06-25T09:00:00+00:00',
};

export const minimalRecord = {
  slug: 'bcs-morning-2026-06-20',
  edition: 'morning',
  issue_no: null,
  title: 'Quiet Session Ahead of Holiday',
  dek: '',
  body: minimalProse,
  tickers: [],
  read_minutes: 2,
  published_at: '2026-06-20T09:00:00+00:00',
};

/** Record that produces no rail panels (empty aside must not render) */
export const bareRecord = {
  slug: 'bare-draft',
  edition: '',
  issue_no: null,
  title: 'Draft Brief',
  dek: '',
  body: 'Short draft note without sections.',
  tickers: [],
  read_minutes: null,
  published_at: null,
};