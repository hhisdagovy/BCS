import { entitledTickers, isEntitlementBlocked } from "./entitlements.ts";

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