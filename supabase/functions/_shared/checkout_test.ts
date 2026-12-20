import { assert, assertEquals } from "jsr:@std/assert";
import {
  buildCheckoutSessionParams,
  checkoutCorsOrigin,
  createRateLimiter,
  entitlementPlanRank,
  existingEntitlementDisplayName,
  existingEntitlementTickers,
  isCheckoutSessionId,
  paymentGate,
  planDisplayName,
  planIdForProductKey,
  purchaseRows,
  refundRevokesEntitlement,
  shouldKeepExistingEntitlement,
  validateCreateCheckoutBody,
} from "./checkout.ts";
import { LIVE_TICKERS, SIGNUM_TICKERS } from "./tickers.ts";
import { mapEntitlements } from "./stripe.ts";

Deno.test("validateCreateCheckoutBody accepts the three plans with terms", () => {
  const single = validateCreateCheckoutBody({ plan: "single", terms_accepted: true });
  assert(single.ok);
  assertEquals(single.plan.productKey, "single_channel");
  assertEquals(single.plan.priceEnv, "STRIPE_PRICE_SINGLE_CHANNEL");
  const bundle = validateCreateCheckoutBody({ plan: "bundle", terms_accepted: true });
  assert(bundle.ok);
  assertEquals(bundle.plan.productKey, "full_bundle");
  assertEquals(bundle.plan.priceEnv, "STRIPE_PRICE_FULL_BUNDLE");
  const oculus = validateCreateCheckoutBody({ plan: "oculus", terms_accepted: true });
  assert(oculus.ok);
  assertEquals(oculus.plan.productKey, "oculus");
  assertEquals(oculus.plan.priceEnv, "STRIPE_PRICE_OCULUS");
  assertEquals(oculus.plan.displayName, "Oculus");
});

Deno.test("validateCreateCheckoutBody refuses prices, metadata, and missing terms", () => {
  for (
    const body of [
      { plan: "single", terms_accepted: true, price: "price_1" },
      { plan: "single", terms_accepted: true, amount: 1 },
      { plan: "single", terms_accepted: true, metadata: { product_key: "full_bundle" } },
      { plan: "single" },
      { plan: "single", terms_accepted: "true" },
      { plan: "oculus", terms_accepted: true, price: "price_1" },
      { plan: "oculus", terms_accepted: true, amount: 799500 },
      { plan: "oculus" },
      // "full" is the stored entitlement value and "full_bundle" already
      // means Signum, in Stripe and here. Neither may ever buy Oculus.
      { plan: "full", terms_accepted: true },
      { plan: "full_bundle", terms_accepted: true },
      { plan: "single_channel", terms_accepted: true },
      { plan: "Oculus", terms_accepted: true },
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
  assertEquals(planDisplayName("oculus"), "Oculus");
  assertEquals(planIdForProductKey("full_bundle"), "bundle");
  assertEquals(planIdForProductKey("oculus"), "oculus");
  assertEquals(planIdForProductKey("full"), "");
  assertEquals(planIdForProductKey("something"), "");
});

Deno.test("Oculus session params sell the Stripe price, tax and invoice included", () => {
  const params = buildCheckoutSessionParams({
    planId: "oculus",
    priceId: "price_oculus_test",
    now: "2026-12-19T00:00:00.000Z",
    origin: "https://pricing.bcs.ad",
  });
  // The amount lives on the Stripe price (STRIPE_PRICE_OCULUS, one-time
  // USD 799500, tax inclusive). The server names the price and nothing
  // here carries an amount the browser could have influenced.
  assertEquals(params.line_items, [{ price: "price_oculus_test", quantity: 1 }]);
  assertEquals(params.mode, "payment");
  assertEquals(params.ui_mode, "embedded");
  assertEquals(params.metadata, {
    product_key: "oculus",
    plan_id: "oculus",
    source: "pricing_sheet",
    terms_accepted_at: "2026-12-19T00:00:00.000Z",
    terms_version: "2026-05-18",
  });
  assertEquals(params.payment_intent_data.metadata, params.metadata);
  assertEquals(params.payment_intent_data.description, "Oculus, lifetime founding membership");
  assertEquals(params.automatic_tax.enabled, true);
  assertEquals(params.invoice_creation.enabled, true);
  assertEquals(params.allow_promotion_codes, true);
  assertEquals(params.customer_creation, "always");
  assert(params.return_url.startsWith("https://pricing.bcs.ad/?checkout=return"));
  assertEquals("amount" in params, false);
});

Deno.test("the rank matrix: wider upgrades in place, nothing ever shrinks", () => {
  const active = (plan: string) => ({ plan, entitlement_status: "active", allowed_tickers: ["SPY"] });
  const incoming = (plan: string) => ({
    plan,
    fulfillmentStatus: plan === "single" ? "pending_channel_selection" : "active",
  });
  // existing -> incoming -> keep existing?
  const matrix: Array<[string, string, boolean]> = [
    ["single", "single", true], // repeat Vigil keeps the chosen ticker
    ["single", "bundle", false],
    ["single", "full", false], // Vigil to Oculus
    ["bundle", "single", true],
    ["bundle", "bundle", true],
    ["bundle", "full", false], // Signum to Oculus, the upgrade the old check blocked
    ["full", "single", true],
    ["full", "bundle", true], // a later Signum can't shrink Oculus to six
    ["full", "full", true],
  ];
  for (const [existing, plan, keep] of matrix) {
    assertEquals(shouldKeepExistingEntitlement(active(existing), incoming(plan)), keep, `${existing} + ${plan}`);
  }
  // An admin grant says admin_created beside plan full; a legacy row may
  // carry only a product_key. Both rank as what they are.
  assertEquals(entitlementPlanRank({ plan: "full", product_key: "admin_created" }), 3);
  assertEquals(entitlementPlanRank({ product_key: "oculus" }), 3);
  assertEquals(entitlementPlanRank({ product_key: "full_bundle" }), 2);
  assertEquals(entitlementPlanRank({ product_key: "single_channel" }), 1);
  assertEquals(entitlementPlanRank({ plan: "FULL" }), 3);
  assert(shouldKeepExistingEntitlement(
    { plan: "full", product_key: "admin_created", entitlement_status: "active" },
    incoming("bundle"),
  ));
  assertEquals(shouldKeepExistingEntitlement(
    { product_key: "full_bundle", fulfillment_status: "active" },
    incoming("full"),
  ), false);
  // Revoked and pending never block, Oculus included. A pending Vigil who
  // buys Oculus simply becomes active with nothing to pick.
  for (const status of ["revoked", "pending_channel_selection", "provisioning_failed", "inactive"]) {
    assertEquals(shouldKeepExistingEntitlement({ plan: "full", entitlement_status: status }, incoming("single")), false, status);
    assertEquals(shouldKeepExistingEntitlement({ plan: "single", entitlement_status: status }, incoming("full")), false, status);
  }
  // An active row nobody can rank survives everything but the whole fleet.
  const mystery = { plan: "legacy", entitlement_status: "active" };
  assert(shouldKeepExistingEntitlement(mystery, incoming("single")));
  assert(shouldKeepExistingEntitlement(mystery, incoming("bundle")));
  assertEquals(shouldKeepExistingEntitlement(mystery, incoming("full")), false);
});

Deno.test("a kept Oculus is greeted as Oculus, at today's eleven", () => {
  const stale = {
    plan: "full",
    product_key: "admin_created",
    entitlement_status: "active",
    allowed_tickers: ["SPY", "NVDA"],
  };
  assertEquals(existingEntitlementTickers(stale), [...LIVE_TICKERS]);
  assertEquals(existingEntitlementTickers(stale).length, 11);
  assertEquals(existingEntitlementDisplayName(stale), "Oculus");
  assertEquals(existingEntitlementDisplayName({ product_key: "oculus" }), "Oculus");
  assertEquals(existingEntitlementDisplayName({ plan: "bundle" }), "Signum");
  assertEquals(existingEntitlementDisplayName({ plan: "single" }), "Vigil");
  assertEquals(existingEntitlementTickers({ plan: "bundle" }), [...SIGNUM_TICKERS]);
});

Deno.test("the Oculus fulfillment row is the admin grant row", () => {
  const entitlement = mapEntitlements({ productKey: "oculus", ticker: "NVDA" });
  const { entitlementRow, accessRow } = purchaseRows({
    userId: "user_1",
    email: "member@example.com",
    productKey: "oculus",
    entitlement,
    checkoutSessionId: "cs_oculus",
    now: "2026-12-19T00:00:00.000Z",
  });
  // admin-create-member writes exactly these plan, ticker, and status
  // fields for Oculus. Only product_key, the session id, and the cleared
  // revocation stamp say Stripe did this one.
  assertEquals(entitlementRow, {
    user_id: "user_1",
    email: "member@example.com",
    product_key: "oculus",
    plan_key: "full",
    plan: "full",
    allowed_ticker: null,
    allowed_tickers: [...LIVE_TICKERS],
    fulfillment_status: "active",
    entitlement_status: "active",
    checkout_session_id: "cs_oculus",
    revoked_at: null,
    revocation_reason: null,
    trial_started_at: null,
    trial_ends_at: null,
    updated_at: "2026-12-19T00:00:00.000Z",
  });
  assertEquals(accessRow, {
    user_id: "user_1",
    entitlement_status: "active",
    telegram_channels: [...LIVE_TICKERS],
    updated_at: "2026-12-19T00:00:00.000Z",
  });
  assertEquals(entitlement.pendingChannelSelection, false);
});

Deno.test("a 100% promotion code grants Oculus, an unpaid session doesn't", () => {
  // The live promotion codes carry no product restriction, so the $0 code
  // covers Oculus the day the price exists. Stripe lands that session as
  // no_payment_required, and the gate has to treat it as money arrived.
  assertEquals(paymentGate("checkout.session.completed", "no_payment_required"), "fulfill");
  const entitlement = mapEntitlements({ productKey: "oculus" });
  assertEquals(entitlement.plan, "full");
  assertEquals(entitlement.allowedTickers, [...LIVE_TICKERS]);
  assertEquals(entitlement.fulfillmentStatus, "active");
  // A bank debit still settling grants nothing yet, Oculus included.
  assertEquals(paymentGate("checkout.session.completed", "unpaid"), "pending");
  assertEquals(paymentGate("checkout.session.async_payment_failed", "unpaid"), "failed");
});

Deno.test("refunding a superseded order leaves the upgrade standing", () => {
  const oculus = { plan: "full", entitlement_status: "active" };
  assertEquals(refundRevokesEntitlement({ plan_key: "bundle", product_key: "full_bundle" }, oculus), false);
  assertEquals(refundRevokesEntitlement({ plan_key: "single" }, oculus), false);
  // Refunding Oculus itself revokes, and so does an order nobody can rank.
  assert(refundRevokesEntitlement({ plan_key: "full", product_key: "oculus" }, oculus));
  assert(refundRevokesEntitlement(null, oculus));
  assert(refundRevokesEntitlement({ plan_key: "bundle" }, { plan: "bundle" }));
});
