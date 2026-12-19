import { entitledTickers, grantedTickers, isEntitlementBlocked, vigilSelectionDecision } from "./entitlements.ts";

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
  // A plan this module does not know keeps its stored tickers as the
  // grant. Oculus used to be that example; admin can grant it as of
  // December 19th, 2026, so it has a real roster below.
  assertEquals(
    entitledTickers({ plan: "legacy_comp", entitlement_status: "active", allowed_tickers: ["SPY", "CRM"] }),
    ["SPY", "CRM"],
  );
  // A stale allowed_ticker beside a newer list must not widen Vigil.
  assertEquals(
    entitledTickers({ plan: "single", entitlement_status: "active", allowed_tickers: ["AMD"], allowed_ticker: "SPY" }),
    ["AMD"],
  );
});

Deno.test("Oculus is the eleven live engines, whatever the row stored", () => {
  const eleven = ["SPY", "TSLA", "META", "AAPL", "AMZN", "CRM", "SPCX", "MSFT", "GOOGL", "TSM", "AMD"];
  assertEquals(entitledTickers({ plan: "full", entitlement_status: "active" }), eleven);
  // A stored row with NVDA or a narrow list cannot shrink or widen it:
  // the plan tracks the live fleet, so demotions land the same day.
  assertEquals(
    entitledTickers({ plan: "full", entitlement_status: "active", allowed_tickers: ["SPY", "NVDA"] }),
    eleven,
  );
  assertEquals(entitledTickers({ plan: "full", entitlement_status: "revoked" }), []);
  assertEquals(
    grantedTickers({ plan: "full", entitlement_status: "revoked", allowed_tickers: ["NVDA"] }),
    [...eleven, "NVDA"],
  );
});

Deno.test("a Vigil seat picks once, staff reopen it", () => {
  const active = { plan: "single", entitlement_status: "active", allowed_ticker: "SPY", allowed_tickers: ["SPY"] };
  assertEquals(vigilSelectionDecision(active, "TSLA").action, "reject");
  assertEquals(vigilSelectionDecision(active, "SPY").action, "noop");
  // Staff reset keeps the old engine on the row so the kick knows its target,
  // and re-picking that same engine still has to flip the row to active.
  const reset = { ...active, entitlement_status: "pending_channel_selection" };
  assertEquals(vigilSelectionDecision(reset, "TSLA"), { action: "allow", previousTickers: ["SPY"] });
  assertEquals(vigilSelectionDecision(reset, "SPY").action, "allow");
  // Legacy row that never got a ticker.
  assertEquals(
    vigilSelectionDecision({ plan: "single", entitlement_status: "active" }, "AMD").action,
    "allow",
  );
  // A stale allowed_ticker beside a newer list doesn't widen the seat, and
  // both channels come back for the kick.
  const stale = { plan: "single", entitlement_status: "pending_channel_selection", allowed_ticker: "SPY", allowed_tickers: ["AMD"] };
  assertEquals(vigilSelectionDecision(stale, "TSLA").previousTickers, ["AMD", "SPY"]);
});
