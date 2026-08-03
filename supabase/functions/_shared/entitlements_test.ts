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

Deno.test("entitledTickers bundle grants all supported tickers", () => {
  const tickers = entitledTickers({ plan: "bundle", entitlement_status: "active" });
  assertEquals(tickers, ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"]);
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
});

Deno.test("entitledTickers null entitlement returns empty", () => {
  assertEquals(entitledTickers(null), []);
});