/**
 * The one roster every edge function reads. Three lists, three jobs, and
 * collapsing them into one SUPPORTED_TICKERS is how the old code ended up
 * selling a shadow engine: NVDA left the live fleet, but the single list
 * kept granting it in the bundle, accepting it for Vigil, and refusing
 * every newer live symbol at the same time.
 *
 * LIVE_TICKERS is the fleet a member can buy today (eleven engines,
 * verified December 18th, 2026; NVDA sits in shadow). SIGNUM_TICKERS is
 * the six-engine bundle, with MSFT in NVDA's old slot, and it stays six:
 * the call on December 18th, 2026 was a swap, not an expansion to all
 * eleven. CHANNEL_TICKERS adds NVDA back for the two places that must
 * remember channels granted in the past, stored single-channel rows and
 * the revocation kick loop, because a member who was let into the NVDA
 * channel still has to be removable from it.
 */

export const LIVE_TICKERS = [
  "SPY",
  "TSLA",
  "META",
  "AAPL",
  "AMZN",
  "CRM",
  "SPCX",
  "MSFT",
  "GOOGL",
  "TSM",
  "AMD",
] as const;

export const SIGNUM_TICKERS = ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"] as const;

export const CHANNEL_TICKERS = [...LIVE_TICKERS, "NVDA"] as const;

/** A ticker a new purchase or a fresh selection may name, or "". */
export function normalizeLiveTicker(value: unknown): string {
  const ticker = String(value ?? "").trim().toUpperCase();
  return (LIVE_TICKERS as readonly string[]).includes(ticker) ? ticker : "";
}

/** A ticker a stored row may still carry, legacy NVDA included, or "". */
export function normalizeChannelTicker(value: unknown): string {
  const ticker = String(value ?? "").trim().toUpperCase();
  return (CHANNEL_TICKERS as readonly string[]).includes(ticker) ? ticker : "";
}
