import { assertEquals } from "jsr:@std/assert";

import {
  buildCheckoutSessionParams,
  purchaseRows,
  shouldKeepExistingEntitlement,
  validateCreateCheckoutBody,
} from "./checkout.ts";
import { entitledTickers, grantedTickers } from "./entitlements.ts";
import {
  channelsToClose,
  formatTrialEnd,
  isTrialEntitlement,
  trialDaysLeft,
  trialExpired,
  trialWelcomePending,
  trialWindow,
  validateTrialSignupBody,
} from "./trial.ts";

const NOW = new Date("2026-12-20T19:14:00Z"); // 2:14 PM Eastern
const trial = {
  plan: "full",
  entitlement_status: "active",
  product_key: "trial",
  allowed_tickers: ["SPY", "TSLA", "META", "AAPL", "AMZN", "CRM", "SPCX", "MSFT", "GOOGL", "TSM", "AMD"],
  trial_started_at: NOW.toISOString(),
  trial_ends_at: trialWindow(NOW).endsAt.toISOString(),
};

Deno.test("a live trial reads as the eleven, an ended one as nothing", () => {
  assertEquals(entitledTickers(trial, NOW).length, 11);
  const day8 = new Date(NOW.getTime() + 8 * 86400 * 1000);
  // The cron hasn't run in this test. The date closes it alone.
  assertEquals(entitledTickers(trial, day8), []);
  assertEquals(trialExpired(trial, day8), true);
  // The kick loop still remembers every channel after the end.
  assertEquals(grantedTickers(trial, []).length, 11);
});

Deno.test("paid rows aren't trials and don't expire", () => {
  const paid = { plan: "full", entitlement_status: "active", trial_ends_at: null };
  assertEquals(isTrialEntitlement(paid), false);
  assertEquals(entitledTickers(paid, new Date("2030-01-01T00:00:00Z")).length, 11);
});

Deno.test("days left reads the way a member would say it", () => {
  assertEquals(trialDaysLeft(trial, NOW), 7);
  assertEquals(trialDaysLeft(trial, new Date(NOW.getTime() + 3600 * 1000)), 7);
  assertEquals(trialDaysLeft(trial, new Date(NOW.getTime() + 6.5 * 86400 * 1000)), 1);
  assertEquals(trialDaysLeft(trial, new Date(NOW.getTime() + 7 * 86400 * 1000)), 0);
});

Deno.test("the end date is plain English, Eastern, ordinal", () => {
  assertEquals(formatTrialEnd(trial.trial_ends_at), "Sunday, December 27th at 2:14 PM Eastern");
  assertEquals(formatTrialEnd("2027-01-01T15:00:00Z"), "Friday, January 1st at 10:00 AM Eastern");
});

Deno.test("a trial never outranks a purchase", () => {
  for (const plan of ["single", "bundle", "full"]) {
    assertEquals(
      shouldKeepExistingEntitlement(trial, { plan, fulfillmentStatus: "active" }),
      false,
    );
  }
  // And a paid Oculus row still keeps its old protection.
  assertEquals(
    shouldKeepExistingEntitlement(
      { plan: "full", entitlement_status: "active" },
      { plan: "single", fulfillmentStatus: "pending_channel_selection" },
    ),
    true,
  );
});

Deno.test("purchase rows clear the trial dates", () => {
  const { entitlementRow } = purchaseRows({
    userId: "u1",
    email: "a@example.com",
    productKey: "single_channel",
    entitlement: {
      plan: "single",
      allowedTicker: "",
      allowedTickers: [],
      fulfillmentStatus: "pending_channel_selection",
      pendingChannelSelection: true,
    },
    checkoutSessionId: "cs_1",
    now: NOW.toISOString(),
  });
  assertEquals(entitlementRow.trial_started_at, null);
  assertEquals(entitlementRow.trial_ends_at, null);
});

Deno.test("conversion closes the difference, ten for Vigil, none for Oculus", () => {
  assertEquals(channelsToClose(trial.allowed_tickers, ["SPY"]).length, 10);
  assertEquals(
    channelsToClose(trial.allowed_tickers, ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"]),
    ["CRM", "SPCX", "GOOGL", "TSM", "AMD"],
  );
  assertEquals(channelsToClose(trial.allowed_tickers, trial.allowed_tickers), []);
});

Deno.test("signup body is the whole contract", () => {
  const good = validateTrialSignupBody({
    first_name: " Ada ",
    last_name: "Lovelace",
    email: " ADA@Example.com ",
    terms_accepted: true,
  });
  assertEquals(good.ok && good.email, "ada@example.com");
  assertEquals(validateTrialSignupBody({ first_name: "A", last_name: "B", email: "a@b.co", terms_accepted: true, days: 30 }).ok, false);
  assertEquals(validateTrialSignupBody({ first_name: "A", last_name: "B", email: "a@mailinator.com", terms_accepted: true }).ok, false);
  assertEquals(validateTrialSignupBody({ first_name: "A", last_name: "B", email: "a@b.co" }).ok, false);
  assertEquals(validateTrialSignupBody({ first_name: "", last_name: "B", email: "a@b.co", terms_accepted: true }).ok, false);
});

Deno.test("checkout accepts an email prefill and nothing wider", () => {
  const ok = validateCreateCheckoutBody({ plan: "bundle", terms_accepted: true, email: "A@Example.com" });
  assertEquals(ok.ok && ok.email, "a@example.com");
  assertEquals(validateCreateCheckoutBody({ plan: "bundle", terms_accepted: true, email: "nope" }).ok, false);
  assertEquals(validateCreateCheckoutBody({ plan: "bundle", terms_accepted: true, amount: 1 }).ok, false);
  const params = buildCheckoutSessionParams({
    planId: "bundle",
    priceId: "price_1",
    now: NOW.toISOString(),
    email: "a@example.com",
  }) as Record<string, unknown>;
  assertEquals(params.customer_email, "a@example.com");
  const bare = buildCheckoutSessionParams({
    planId: "bundle",
    priceId: "price_1",
    now: NOW.toISOString(),
  }) as Record<string, unknown>;
  assertEquals("customer_email" in bare, false);
});

Deno.test("only a live trial with no welcome stamp earns a resend", () => {
  const ledger = {
    status: "active",
    user_id: "user-1",
    ends_at: trialWindow(NOW).endsAt.toISOString(),
    welcome_sent_at: null,
  };
  assertEquals(trialWelcomePending(ledger, NOW), true);
  // The stamp is the whole guard: one successful send ends the retries.
  assertEquals(trialWelcomePending({ ...ledger, welcome_sent_at: NOW.toISOString() }, NOW), false);
  assertEquals(trialWelcomePending({ ...ledger, status: "converted" }, NOW), false);
  assertEquals(trialWelcomePending({ ...ledger, status: "expired" }, NOW), false);
  assertEquals(trialWelcomePending({ ...ledger, user_id: null }, NOW), false);
  assertEquals(trialWelcomePending(null, NOW), false);
  // Still marked active because the cron hasn't run, but the week is over.
  // A welcome into a closed trial would be a lie.
  const day8 = new Date(NOW.getTime() + 8 * 86400 * 1000);
  assertEquals(trialWelcomePending(ledger, day8), false);
});
