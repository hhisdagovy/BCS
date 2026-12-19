import { entitledTickers, grantedTickers, isEntitlementBlocked } from "./entitlements.ts";

import { assertEquals } from "jsr:@std/assert";

Deno.test("isEntitlementBlocked covers revoke and inactive paths", () => {
  assertEquals(isEntitlementBlocked("revoked"), true);
  assertEquals(isEntitlementBlocked("REVOKED"), true);
  assertEquals(isEntitlementBlocked("inactive"), true);
  assertEquals(isEntitlementBlocked("provisioning_failed"), true);
  assertEquals(isEntitlementBlocked("active"), false);
  assertEquals(isEntitlementBlocked(""), false);
});

Deno.test("entitledTickers returns empty for revoked members", () => {
  assertEquals(
    entitledTickers({
      plan: "bundle",
      entitlement_status: "revoked",
      allowed_tickers: ["SPY", "NVDA"],
    }),
    [],
  );
});

Deno.test("entitledTickers bundle grants Signum, stale row or not", () => {
  assertEquals(
    entitledTickers({ plan: "bundle", entitlement_status: "active" }),
    ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"],
  );
  // A comp row written before the swap still stores NVDA. The plan wins.
  assertEquals(
    entitledTickers({
      plan: "bundle",
      entitlement_status: "active",
      allowed_tickers: ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"],
    }),
    ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"],
  );
});

Deno.test("entitledTickers single plan respects allowed_tickers", () => {
  assertEquals(
    entitledTickers({
      plan: "single",
      entitlement_status: "active",
      allowed_tickers: ["meta", "FAKE"],
    }),
    ["META"],
  );
  // Newer live symbols provision correctly, and a legacy single NVDA row
  // keeps reading as NVDA instead of vanishing.
  assertEquals(
    entitledTickers({ plan: "single", entitlement_status: "active", allowed_tickers: ["MSFT"] }),
    ["MSFT"],
  );
  assertEquals(
    entitledTickers({ plan: "single", entitlement_status: "active", allowed_tickers: ["NVDA"] }),
    ["NVDA"],
  );
});

Deno.test("entitledTickers null entitlement returns empty", () => {
  assertEquals(entitledTickers(null), []);
});
Deno.test("grantedTickers remembers every grant, status and swap notwithstanding", () => {
  // A revoked Signum member from before the swap sat in NVDA and holds
  // MSFT now, so the kick owes both, and nothing outside the grant.
  assertEquals(
    grantedTickers(
      { plan: "bundle", entitlement_status: "revoked", allowed_tickers: ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"] },
      ["SPY", "NVDA"],
    ),
    ["SPY", "TSLA", "META", "AAPL", "AMZN", "MSFT", "NVDA"],
  );
  assertEquals(
    grantedTickers({ plan: "single", entitlement_status: "revoked", allowed_tickers: ["AMD"], allowed_ticker: "SPY" }),
    ["SPY", "AMD"],
  );
  assertEquals(grantedTickers(null, ["MSFT", "FAKE"]), ["MSFT"]);
  assertEquals(grantedTickers(null), []);
});

Deno.test("entitledTickers leaves an unknown plan on its stored row", () => {
  // Oculus is not sold through checkout yet. If a row ever carries it, the
  // stored tickers are the grant; this module does not invent a roster.
  assertEquals(
    entitledTickers({ plan: "oculus", entitlement_status: "active", allowed_tickers: ["SPY", "CRM"] }),
    ["SPY", "CRM"],
  );
  // A stale allowed_ticker beside a newer list must not widen Vigil.
  assertEquals(
    entitledTickers({ plan: "single", entitlement_status: "active", allowed_tickers: ["AMD"], allowed_ticker: "SPY" }),
    ["AMD"],
  );
});
