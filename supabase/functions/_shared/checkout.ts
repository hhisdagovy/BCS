/**
 * Pure checkout logic shared by create-checkout-session (the browser-facing
 * function) and stripe-checkout-fulfillment (the webhook). Everything here
 * is side-effect free on purpose: the money decisions (which price a plan
 * maps to, when a session may be fulfilled, when an existing membership
 * must not be reduced) stay testable without Stripe or Supabase.
 *
 * Plan ids are the only thing the browser gets to choose. Prices,
 * product keys, and metadata are decided here and in the function secrets,
 * never in a request body.
 */

import { LIVE_TICKERS, SIGNUM_TICKERS } from "./tickers.ts";
import { isPlausibleEmail, isTrialEntitlement, normalizeEmail } from "./trial.ts";

export const CHECKOUT_PLANS = {
  single: {
    planId: "single",
    productKey: "single_channel",
    priceEnv: "STRIPE_PRICE_SINGLE_CHANNEL",
    displayName: "Vigil",
  },
  bundle: {
    planId: "bundle",
    productKey: "full_bundle",
    priceEnv: "STRIPE_PRICE_FULL_BUNDLE",
    displayName: "Signum",
  },
  // The browser says "oculus"; the entitlement row says plan "full".
  // That is not two names for fun: "full" is what the admin grant has
  // written since December 19th, 2026, what every reader (dashboard,
  // History, Telegram, journal, planner, trade desk) already understands,
  // and the only wide value the bcs_entitlements plan check allows.
  // Keeping the browser id distinct also keeps "full" and "full_bundle"
  // refused at the door, where they read like product keys.
  oculus: {
    planId: "oculus",
    productKey: "oculus",
    priceEnv: "STRIPE_PRICE_OCULUS",
    displayName: "Oculus",
  },
} as const;

export type CheckoutPlanId = keyof typeof CHECKOUT_PLANS;

/**
 * The Terms page the sheet's checkbox links to, by its effective date.
 * Bump this when terms.html gets a new effective date, so session metadata
 * always records which text the member accepted.
 */
export const TERMS_VERSION = "2026-05-18";

export const CHECKOUT_RETURN_URL =
  "https://bcs.ad/pricing/?checkout=return&session_id={CHECKOUT_SESSION_ID}";

// pricing.bcs.ad serves the same pricing page in place (VPS reverse proxy,
// December 18th, 2026), so a buyer who started there should land back
// there, not get bounced to a different address after paying. The return
// URL is chosen from the already-validated CORS origin, never from
// anything in the request body.
export function checkoutReturnUrl(origin: string | null | undefined): string {
  return origin === "https://pricing.bcs.ad"
    ? "https://pricing.bcs.ad/?checkout=return&session_id={CHECKOUT_SESSION_ID}"
    : CHECKOUT_RETURN_URL;
}

export const PAYMENT_PENDING_STATUS = "payment_pending";
export const PAYMENT_FAILED_STATUS = "payment_failed";

export function planDisplayName(productKey: string): string {
  for (const plan of Object.values(CHECKOUT_PLANS)) {
    if (plan.productKey === productKey) return plan.displayName;
  }
  return CHECKOUT_PLANS.single.displayName;
}

export function planIdForProductKey(productKey: unknown): CheckoutPlanId | "" {
  const key = String(productKey ?? "").trim();
  for (const plan of Object.values(CHECKOUT_PLANS)) {
    if (plan.productKey === key) return plan.planId;
  }
  return "";
}

export type CreateCheckoutValidation =
  | { ok: true; plan: (typeof CHECKOUT_PLANS)[CheckoutPlanId]; email: string }
  | { ok: false; status: number; error: string };

/**
 * The whole browser contract: { plan: "single" | "bundle" | "oculus",
 * terms_accepted: true }. Unknown fields are rejected rather than ignored,
 * so a request carrying a price, an amount, or metadata fails loudly
 * instead of looking like it worked.
 */
export function validateCreateCheckoutBody(body: unknown): CreateCheckoutValidation {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, error: "Expected a JSON object." };
  }
  const record = body as Record<string, unknown>;
  const unknown = Object.keys(record).filter(
    (key) => key !== "plan" && key !== "terms_accepted" && key !== "email",
  );
  if (unknown.length) {
    return {
      ok: false,
      status: 400,
      error: `Unexpected fields: ${unknown.join(", ")}. Send only plan, terms_accepted, and optionally email.`,
    };
  }
  const planId = String(record.plan ?? "").trim();
  if (!(planId in CHECKOUT_PLANS)) {
    return { ok: false, status: 400, error: 'Plan must be "single", "bundle", or "oculus".' };
  }
  if (record.terms_accepted !== true) {
    return {
      ok: false,
      status: 400,
      error: "Terms must be accepted before checkout can start.",
    };
  }
  // Optional, and only ever a prefill. A trial member who checks out
  // under a different address would become a second identity instead of
  // a conversion, with the trial still running beside the purchase, so
  // the dashboard and pricing pass the address they already know. Stripe
  // still collects and confirms it; fulfillment trusts the session.
  const email = record.email === undefined ? "" : normalizeEmail(record.email);
  if (email && !isPlausibleEmail(email)) {
    return { ok: false, status: 400, error: "That email address doesn't look right." };
  }
  return { ok: true, plan: CHECKOUT_PLANS[planId as CheckoutPlanId], email };
}

/**
 * Checkout Session parameters for Stripe's Embedded Checkout.
 *
 * ui_mode is "embedded" because this repo pins npm:stripe@18.0.0 with API
 * version 2024-06-20. Stripe renamed the value to "embedded_page" in
 * 2026-03-25.dahlia, and each version rejects the other version's names,
 * so this string must move only when the pinned API version moves.
 *
 * Consent is our own checkbox, not consent_collection. Stripe rejects
 * consent_collection.terms_of_service="required" unless a terms URL is set
 * in Dashboard public details, which would make checkout depend on a
 * dashboard field nobody here can verify. The server timestamps acceptance
 * into metadata instead; the browser only says it happened.
 */
export function buildCheckoutSessionParams({
  planId,
  priceId,
  now,
  origin,
  email,
}: {
  planId: CheckoutPlanId;
  priceId: string;
  now: string;
  origin?: string | null;
  email?: string;
}) {
  const plan = CHECKOUT_PLANS[planId];
  const metadata = {
    product_key: plan.productKey,
    plan_id: plan.planId,
    source: "pricing_sheet",
    terms_accepted_at: now,
    terms_version: TERMS_VERSION,
  };
  return {
    ui_mode: "embedded" as const,
    mode: "payment" as const,
    line_items: [{ price: priceId, quantity: 1 }],
    return_url: checkoutReturnUrl(origin),
    // A Customer on every purchase, so refunds and the lifecycle webhook
    // always have someone to point at. One-time payments otherwise skip it.
    customer_creation: "always" as const,
    ...(email ? { customer_email: email } : {}),
    phone_number_collection: { enabled: true },
    // Mirror the live Payment Links, verified December 18th, 2026. Both
    // links calculate tax automatically on tax-inclusive prices, create an
    // invoice, and collect an individual name plus an optional business
    // name. The embedded sheet must not quietly drop tax or the invoice.
    // Name collection stays out: Stripe already collects the payer name,
    // and name_collection postdates the pinned 2024-06-20 API version.
    automatic_tax: { enabled: true },
    invoice_creation: { enabled: true },
    // Harmless when no promotion codes exist, and the founding prices may
    // want one later. Codes only ever come from the Stripe Dashboard.
    allow_promotion_codes: true,
    metadata,
    payment_intent_data: {
      metadata,
      description: `${plan.displayName}, lifetime founding membership`,
    },
  };
}

export type PaymentGate = "fulfill" | "pending" | "failed" | "ignore";

export const FULFILLMENT_EVENT_TYPES = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
] as const;

/**
 * When a session may grant access. Bank debit and other delayed methods
 * complete the session while payment_status is still "unpaid", so
 * completed alone proves nothing about money. Access waits for "paid"
 * (or "no_payment_required", which is how a 100% promotion code lands).
 * A failed async payment never grants anything, whatever it says.
 */
export function paymentGate(eventType: string, paymentStatus: unknown): PaymentGate {
  if (eventType === "checkout.session.async_payment_failed") return "failed";
  if (
    eventType !== "checkout.session.completed" &&
    eventType !== "checkout.session.async_payment_succeeded"
  ) {
    return "ignore";
  }
  const status = String(paymentStatus ?? "").trim();
  if (status === "paid" || status === "no_payment_required") return "fulfill";
  return "pending";
}

export interface ExistingEntitlement {
  plan?: unknown;
  plan_key?: unknown;
  product_key?: unknown;
  entitlement_status?: unknown;
  fulfillment_status?: unknown;
  allowed_ticker?: unknown;
  allowed_tickers?: unknown;
  trial_started_at?: unknown;
  trial_ends_at?: unknown;
}

/**
 * How wide a plan is, for upgrade and refund decisions. Entitlement rows
 * say single / bundle / full (full is Oculus, see CHECKOUT_PLANS), orders
 * carry the same plan_key, and older rows may carry only a product_key.
 * The plan wins when it is one we know, because an admin grant says
 * product_key "admin_created" beside a perfectly good plan. 0 means the
 * row names nothing recognizable.
 */
export function entitlementPlanRank(row: ExistingEntitlement | null | undefined): number {
  if (!row) return 0;
  const plan = String(row.plan_key ?? row.plan ?? "").trim().toLowerCase();
  if (plan === "single") return 1;
  if (plan === "bundle") return 2;
  if (plan === "full" || plan === "oculus") return 3;
  const product = String(row.product_key ?? "").trim().toLowerCase();
  if (product === CHECKOUT_PLANS.single.productKey) return 1;
  if (product === CHECKOUT_PLANS.bundle.productKey) return 2;
  if (product === CHECKOUT_PLANS.oculus.productKey) return 3;
  return 0;
}

/**
 * A purchase must never reduce access a member already has, and a wider
 * purchase upgrades the one entitlement row in place. Rank decides both:
 * a Signum member buying Vigil keeps Signum, an Oculus member buying
 * anything keeps Oculus, a repeat purchase keeps what is there (a fresh
 * Vigil row is pending_channel_selection and would wipe the chosen
 * ticker), and only a strictly wider plan replaces an active row. The
 * earlier bundle-or-nothing check would have blocked the Signum to
 * Oculus upgrade it now allows.
 *
 * A revoked, pending, or absent row never blocks a fresh purchase. An
 * active row whose plan nobody recognizes is kept against everything
 * except Oculus, since Oculus is the whole live fleet and the one
 * purchase that cannot be narrower than whatever that row was.
 */
export function shouldKeepExistingEntitlement(
  existing: ExistingEntitlement | null | undefined,
  incoming: { plan: string; fulfillmentStatus: string },
): boolean {
  if (!existing) return false;
  const existingStatus = String(
    existing.entitlement_status ?? existing.fulfillment_status ?? "",
  ).trim().toLowerCase();
  if (existingStatus !== "active") return false;
  // A trial never outranks a purchase. It reads as active plan "full",
  // rank 3, so without this line a Vigil buyer would keep eleven engines
  // and the expiry job would later kick somebody who paid. The purchase
  // always replaces the trial, and fulfillment closes the difference.
  if (isTrialEntitlement(existing as Record<string, unknown>)) return false;

  const existingRank = entitlementPlanRank(existing);
  const incomingRank = entitlementPlanRank({ plan: incoming.plan });
  if (existingRank === 0) return incomingRank < 3;
  return incomingRank <= existingRank;
}

/**
 * Whether refunding (or disputing) one order should revoke the member's
 * current access. A full refund of a purchase the member has since
 * upgraded past must not take the upgrade with it: refunding last
 * month's Signum after this month's Oculus leaves Oculus standing, and
 * so does refunding a repeat Vigil an Oculus member never needed. An
 * order as wide as the current row, or one nobody can rank, revokes
 * exactly as it always has.
 */
export function refundRevokesEntitlement(
  order: ExistingEntitlement | null | undefined,
  entitlement: ExistingEntitlement | null | undefined,
): boolean {
  const orderRank = entitlementPlanRank(order);
  if (orderRank === 0) return true;
  return orderRank >= entitlementPlanRank(entitlement);
}

export function existingEntitlementTickers(
  existing: ExistingEntitlement | null | undefined,
): string[] {
  if (!existing) return [];
  // A kept plan is the plan as sold today. Reading the stored row here
  // would put NVDA back in the welcome email of a repeat purchase, and
  // would freeze Oculus at whatever the fleet looked like on grant day.
  const rank = entitlementPlanRank(existing);
  if (rank === 3) return [...LIVE_TICKERS];
  if (rank === 2) return [...SIGNUM_TICKERS];
  if (Array.isArray(existing.allowed_tickers)) {
    return existing.allowed_tickers.map((t) => String(t).trim()).filter(Boolean);
  }
  const single = String(existing.allowed_ticker ?? "").trim();
  return single ? [single] : [];
}

export interface MappedEntitlement {
  plan: string;
  allowedTicker: string;
  allowedTickers: string[];
  fulfillmentStatus: string;
  pendingChannelSelection: boolean;
}

/**
 * The two rows a fulfilled purchase upserts, both on user_id, which is
 * what makes an upgrade an upgrade in place rather than a second
 * entitlement. Field for field this is the row admin-create-member
 * writes, with two honest differences: product_key names what Stripe
 * sold instead of "admin_created", and checkout_session_id records the
 * session that paid for it. Oculus therefore lands exactly where an
 * admin grant lands, plan "full" at the eleven live engines, and every
 * reader that already handles the grant handles the purchase.
 */
export function purchaseRows({
  userId,
  email,
  productKey,
  entitlement,
  checkoutSessionId,
  now,
}: {
  userId: string | null;
  email: string;
  productKey: string;
  entitlement: MappedEntitlement;
  checkoutSessionId: string;
  now: string;
}) {
  return {
    entitlementRow: {
      user_id: userId,
      email,
      product_key: productKey,
      plan_key: entitlement.plan,
      plan: entitlement.plan,
      allowed_ticker: entitlement.allowedTicker || null,
      allowed_tickers: entitlement.allowedTickers,
      fulfillment_status: entitlement.fulfillmentStatus,
      entitlement_status: entitlement.fulfillmentStatus,
      checkout_session_id: checkoutSessionId,
      // A member who buys again after a refund isn't revoked anymore,
      // and the stamp shouldn't keep saying they are.
      revoked_at: null,
      revocation_reason: null,
      // A paid row is never a trial. Clearing the dates is what makes
      // the expiry job structurally unable to kick a converted member.
      // Deploy order matters: the trial migration adds these columns,
      // so it runs before this function ships.
      trial_started_at: null,
      trial_ends_at: null,
      updated_at: now,
    },
    accessRow: {
      user_id: userId,
      entitlement_status: entitlement.fulfillmentStatus,
      telegram_channels: entitlement.allowedTickers,
      updated_at: now,
    },
  };
}

/**
 * Best-effort in-memory rate sanity for the public endpoint. Edge isolates
 * are ephemeral and shared, so this blunts a script hammering session
 * creation from one address; it is not a security boundary. Legitimate
 * checkout needs one session, maybe a few retries.
 */
export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, number[]>();
  return {
    allow(key: string, now: number): boolean {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      if (hits.size > 5000) {
        for (const [k, v] of hits) {
          if (!v.length || now - v[v.length - 1] >= windowMs) hits.delete(k);
        }
      }
      return true;
    },
  };
}

const ALLOWED_ORIGINS = new Set([
  "https://bcs.ad",
  "https://www.bcs.ad",
  "https://pricing.bcs.ad",
]);

/**
 * CORS for the pricing sheet: the live site, plus localhost previews on any
 * port. A request with no Origin (curl, health checks) isn't a browser and
 * passes without CORS headers; a browser on some other site gets refused.
 */
export function checkoutCorsOrigin(origin: string | null): string | null | false {
  if (!origin) return null;
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  try {
    const url = new URL(origin);
    if (
      (url.protocol === "http:" || url.protocol === "https:") &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    ) {
      return origin;
    }
  } catch {
    return false;
  }
  return false;
}

export function isCheckoutSessionId(value: unknown): boolean {
  return /^cs_[A-Za-z0-9_]{8,250}$/.test(String(value ?? ""));
}

/** The plan name a kept entitlement should be greeted by in email. */
export function existingEntitlementDisplayName(
  existing: ExistingEntitlement | null | undefined,
): string {
  const rank = entitlementPlanRank(existing);
  if (rank === 3) return CHECKOUT_PLANS.oculus.displayName;
  if (rank === 2) return CHECKOUT_PLANS.bundle.displayName;
  return CHECKOUT_PLANS.single.displayName;
}
