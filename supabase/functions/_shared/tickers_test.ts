import { assertEquals } from "jsr:@std/assert";

import {
  CHANNEL_TICKERS,
  LIVE_TICKERS,
  normalizeChannelTicker,
  normalizeLiveTicker,
  SIGNUM_TICKERS,
} from "./tickers.ts";

Deno.test("Signum is six engines with MSFT in NVDA's old slot", () => {
  assertEquals(SIGNUM_TICKERS, ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"]);
  assertEquals(SIGNUM_TICKERS.length, 6);
  // The December 18th, 2026 call was a swap. Every Signum engine is live,
  // and the bundle did not quietly become the whole fleet.
  for (const ticker of SIGNUM_TICKERS) {
    assertEquals((LIVE_TICKERS as readonly string[]).includes(ticker), true, ticker);
  }
});

Deno.test("the live fleet carries eleven engines and not shadow NVDA", () => {
  assertEquals(LIVE_TICKERS.length, 11);
  assertEquals((LIVE_TICKERS as readonly string[]).includes("NVDA"), false);
  assertEquals(normalizeLiveTicker(" msft "), "MSFT");
  assertEquals(normalizeLiveTicker("CRM"), "CRM");
  assertEquals(normalizeLiveTicker("NVDA"), "");
  assertEquals(normalizeLiveTicker("BABA"), "");
});

Deno.test("channel memory keeps NVDA so old grants stay readable and kickable", () => {
  assertEquals(CHANNEL_TICKERS.length, 12);
  assertEquals(normalizeChannelTicker("nvda"), "NVDA");
  assertEquals(normalizeChannelTicker("FAKE"), "");
});
