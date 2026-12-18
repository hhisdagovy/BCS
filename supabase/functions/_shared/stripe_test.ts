import {
  deriveProductKey,
  ENTITLEMENT_STATUS,
  mapEntitlements,
  normalizeEmail,
  normalizeTicker,
  PRODUCT_KEYS,
} from "./stripe.ts";

import { assertEquals, assertThrows } from "jsr:@std/assert";

Deno.test("normalizeEmail lowercases and trims", () => {
  assertEquals(normalizeEmail("  User@Example.COM  "), "user@example.com");
  assertEquals(normalizeEmail(null), "");
});

Deno.test("normalizeTicker accepts live engines only", () => {
  assertEquals(normalizeTicker(" spy "), "SPY");
  assertEquals(normalizeTicker("googl"), "GOOGL");
  assertEquals(normalizeTicker("msft"), "MSFT");
  // Shadow engines are not for sale, NVDA included.
  assertEquals(normalizeTicker("nvda"), "");
  assertEquals(normalizeTicker(""), "");
});

Deno.test("deriveProductKey reads checkout metadata", () => {
  assertEquals(
    deriveProductKey({ metadata: { product_key: PRODUCT_KEYS.FULL_BUNDLE } }),
    PRODUCT_KEYS.FULL_BUNDLE,
  );
  assertEquals(
    deriveProductKey({
      lineItems: [{ price: { metadata: { product_key: PRODUCT_KEYS.SINGLE_CHANNEL } } }],
    }),
    PRODUCT_KEYS.SINGLE_CHANNEL,
  );
  assertEquals(deriveProductKey({ metadata: {} }), "");
});

Deno.test("mapEntitlements full bundle grants all six tickers", () => {
  const mapped = mapEntitlements({ productKey: PRODUCT_KEYS.FULL_BUNDLE });
  assertEquals(mapped.plan, "bundle");
  assertEquals(mapped.allowedTickers, ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"]);
  assertEquals(mapped.fulfillmentStatus, ENTITLEMENT_STATUS.ACTIVE);
  assertEquals(mapped.pendingChannelSelection, false);
});

Deno.test("mapEntitlements single channel requires ticker", () => {
  const withTicker = mapEntitlements({
    productKey: PRODUCT_KEYS.SINGLE_CHANNEL,
    ticker: "msft",
  });
  assertEquals(withTicker.plan, "single");
  assertEquals(withTicker.allowedTicker, "MSFT");
  assertEquals(withTicker.allowedTickers, ["MSFT"]);

  // NVDA in checkout metadata buys a pending selection, not a shadow grant.
  const shadow = mapEntitlements({
    productKey: PRODUCT_KEYS.SINGLE_CHANNEL,
    ticker: "nvda",
  });
  assertEquals(shadow.allowedTickers, []);
  assertEquals(shadow.fulfillmentStatus, ENTITLEMENT_STATUS.PENDING_CHANNEL_SELECTION);
  assertEquals(withTicker.fulfillmentStatus, ENTITLEMENT_STATUS.ACTIVE);

  const pending = mapEntitlements({ productKey: PRODUCT_KEYS.SINGLE_CHANNEL });
  assertEquals(pending.allowedTickers, []);
  assertEquals(pending.fulfillmentStatus, ENTITLEMENT_STATUS.PENDING_CHANNEL_SELECTION);
  assertEquals(pending.pendingChannelSelection, true);
});

Deno.test("mapEntitlements rejects unknown product key", () => {
  assertThrows(
    () => mapEntitlements({ productKey: "mystery_plan" }),
    Error,
    "Unsupported product key",
  );
});