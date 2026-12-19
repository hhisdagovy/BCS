import { assert, assertEquals } from "jsr:@std/assert";
import {
  buildCheckoutSessionParams,
  checkoutCorsOrigin,
  createRateLimiter,
  existingEntitlementTickers,
  isCheckoutSessionId,
  paymentGate,
  planDisplayName,
  planIdForProductKey,
  shouldKeepExistingEntitlement,
  validateCreateCheckoutBody,
} from "./checkout.ts";

Deno.test("validateCreateCheckoutBody accepts the two plans with terms", () => {
  const single = validateCreateCheckoutBody({ plan: "single", terms_accepted: true });
  assert(single.ok);
  assertEquals(single.plan.productKey, "single_channel");
  assertEquals(single.plan.priceEnv, "STRIPE_PRICE_SINGLE_CHANNEL");
  const bundle = validateCreateCheckoutBody({ plan: "bundle", terms_accepted: true });
  assert(bundle.ok);
  assertEquals(bundle.plan.productKey, "full_bundle");
  assertEquals(bundle.plan.priceEnv, "STRIPE_PRICE_FULL_BUNDLE");
});

Deno.test("validateCreateCheckoutBody refuses prices, metadata, and missing terms", () => {
  for (
    const body of [
      { plan: "single", terms_accepted: true, price: "price_1" },
      { plan: "single", terms_accepted: true, amount: 1 },
      { plan: "single", terms_accepted: true, metadata: { product_key: "full_bundle" } },
      { plan: "single" },
      { plan: "single", terms_accepted: "true" },
      { plan: "oculus", terms_accepted: true },
      { plan: "full_bundle", terms_accepted: true },
      null,
      "single",
      [{ plan: "single", terms_accepted: true }],
    ]
  ) {
    assertEquals(validateCreateCheckoutBody(body).ok, false, JSON.stringify(body));
  }
});

Deno.test("buildCheckoutSessionParams carries fulfillment and terms metadata", () => {
  const params = buildCheckoutSessionParams({
    planId: "bundle",
    priceId: "price_test",
    now: "2026-12-18T00:00:00.000Z",
  });
  // The pinned 2024-06-20 API calls it "embedded"; dahlia renamed it.
  assertEquals(params.ui_mode, "embedded");
  assertEquals(params.mode, "payment");
  assertEquals(params.line_items, [{ price: "price_test", quantity: 1 }]);
  assertEquals(params.metadata.product_key, "full_bundle");
  assertEquals(params.metadata.source, "pricing_sheet");
  assertEquals(params.metadata.terms_accepted_at, "2026-12-18T00:00:00.000Z");
  assertEquals(params.metadata.terms_version, "2026-05-18");
  assertEquals(params.payment_intent_data.metadata, params.metadata);
  assertEquals(params.phone_number_collection.enabled, true);
  assertEquals(params.automatic_tax.enabled, true);
  assertEquals(params.invoice_creation.enabled, true);
  assert(params.return_url.startsWith("https://bcs.ad/pricing/?"));
  assert(params.return_url.includes("{CHECKOUT_SESSION_ID}"));
  assertEquals("consent_collection" in params, false);
  // A buyer who started on pricing.bcs.ad returns there after paying.
  const sub = buildCheckoutSessionParams({
    planId: "single",
    priceId: "price_test",
    now: "2026-12-18T00:00:00.000Z",
    origin: "https://pricing.bcs.ad",
  });
  assert(sub.return_url.startsWith("https://pricing.bcs.ad/?checkout=return"));
  assert(sub.return_url.includes("{CHECKOUT_SESSION_ID}"));
});

Deno.test("paymentGate waits for money, not for a completed form", () => {
  assertEquals(paymentGate("checkout.session.completed", "paid"), "fulfill");
  assertEquals(paymentGate("checkout.session.completed", "no_payment_required"), "fulfill");
  // Bank debit completes the session days before it settles.
  assertEquals(paymentGate("checkout.session.completed", "unpaid"), "pending");
  assertEquals(paymentGate("checkout.session.completed", null), "pending");
  assertEquals(paymentGate("checkout.session.async_payment_succeeded", "paid"), "fulfill");
  assertEquals(paymentGate("checkout.session.async_payment_failed", "unpaid"), "failed");
  assertEquals(paymentGate("checkout.session.async_payment_failed", "paid"), "failed");
  assertEquals(paymentGate("payment_intent.succeeded", "paid"), "ignore");
});

Deno.test("shouldKeepExistingEntitlement never reduces active access", () => {
  const bundle = { plan: "bundle", entitlement_status: "active" };
  const single = { plan: "single", entitlement_status: "active", allowed_tickers: ["SPY"] };
  // A Signum member buying Vigil keeps Signum. This was the live bug.
  assert(shouldKeepExistingEntitlement(bundle, { plan: "single", fulfillmentStatus: "pending_channel_selection" }));
  assert(shouldKeepExistingEntitlement(bundle, { plan: "bundle", fulfillmentStatus: "active" }));
  // Repeat Vigil must not wipe the chosen ticker; an upgrade goes through.
  assert(shouldKeepExistingEntitlement(single, { plan: "single", fulfillmentStatus: "pending_channel_selection" }));
  assertEquals(shouldKeepExistingEntitlement(single, { plan: "bundle", fulfillmentStatus: "active" }), false);
  // Revoked, pending, and absent rows never block a fresh purchase.
  assertEquals(shouldKeepExistingEntitlement({ plan: "bundle", entitlement_status: "revoked" }, { plan: "single", fulfillmentStatus: "x" }), false);
  assertEquals(shouldKeepExistingEntitlement({ plan: "single", entitlement_status: "pending_channel_selection" }, { plan: "single", fulfillmentStatus: "x" }), false);
  assertEquals(shouldKeepExistingEntitlement(null, { plan: "single", fulfillmentStatus: "x" }), false);
  // Older rows may carry only product_key / fulfillment_status.
  assert(shouldKeepExistingEntitlement(
    { product_key: "full_bundle", fulfillment_status: "active" },
    { plan: "single", fulfillmentStatus: "pending_channel_selection" },
  ));
  assertEquals(existingEntitlementTickers(single), ["SPY"]);
  assertEquals(existingEntitlementTickers({ allowed_ticker: "META" }), ["META"]);
  // A kept bundle greets the member with Signum as sold today, even when
  // the stored row predates the MSFT swap.
  assertEquals(
    existingEntitlementTickers({
      plan: "bundle",
      allowed_tickers: ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"],
    }),
    ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"],
  );
  assertEquals(existingEntitlementTickers(null), []);
});

Deno.test("checkoutCorsOrigin allows the site and local previews only", () => {
  assertEquals(checkoutCorsOrigin("https://bcs.ad"), "https://bcs.ad");
  assertEquals(checkoutCorsOrigin("https://www.bcs.ad"), "https://www.bcs.ad");
  assertEquals(checkoutCorsOrigin("https://pricing.bcs.ad"), "https://pricing.bcs.ad");
  assertEquals(checkoutCorsOrigin("https://pricing.bcs.ad.evil.example"), false);
  assertEquals(checkoutCorsOrigin("http://127.0.0.1:8123"), "http://127.0.0.1:8123");
  assertEquals(checkoutCorsOrigin("http://localhost:3000"), "http://localhost:3000");
  assertEquals(checkoutCorsOrigin(null), null);
  assertEquals(checkoutCorsOrigin("https://evil.example"), false);
  assertEquals(checkoutCorsOrigin("https://bcs.ad.evil.example"), false);
  assertEquals(checkoutCorsOrigin("not a url"), false);
});

Deno.test("rate limiter, session ids, and plan names", () => {
  const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
  assert(limiter.allow("a", 0));
  assert(limiter.allow("a", 10));
  assertEquals(limiter.allow("a", 20), false);
  assert(limiter.allow("b", 20));
  assert(limiter.allow("a", 2000));
  assert(isCheckoutSessionId("cs_test_a1B2c3D4"));
  assertEquals(isCheckoutSessionId("pi_12345678"), false);
  assertEquals(isCheckoutSessionId("cs_"), false);
  assertEquals(planDisplayName("single_channel"), "Vigil");
  assertEquals(planDisplayName("full_bundle"), "Signum");
  assertEquals(planIdForProductKey("full_bundle"), "bundle");
  assertEquals(planIdForProductKey("something"), "");
});
