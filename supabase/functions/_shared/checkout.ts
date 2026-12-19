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

import { SIGNUM_TICKERS } from "./tickers.ts";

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
  return productKey === CHECKOUT_PLANS.bundle.productKey
    ? CHECKOUT_PLANS.bundle.displayName
    : CHECKOUT_PLANS.single.displayName;
}

export function planIdForProductKey(productKey: unknown): CheckoutPlanId | "" {
  const key = String(productKey ?? "").trim();
  for (const plan of Object.values(CHECKOUT_PLANS)) {
    if (plan.productKey === key) return plan.planId;
  }
  return "";
}

export type CreateCheckoutValidation =
  | { ok: true; plan: (typeof CHECKOUT_PLANS)[CheckoutPlanId] }
  | { ok: false; status: number; error: string };

/**
 * The whole browser contract: { plan: "single" | "bundle",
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
    (key) => key !== "plan" && key !== "terms_accepted",
  );
  if (unknown.length) {
    return {
      ok: false,
      status: 400,
      error: `Unexpected fields: ${unknown.join(", ")}. Send only plan and terms_accepted.`,
    };
  }
  const planId = String(record.plan ?? "").trim();
  if (planId !== "single" && planId !== "bundle") {
    return { ok: false, status: 400, error: 'Plan must be "single" or "bundle".' };
  }
  if (record.terms_accepted !== true) {
    return {
      ok: false,
      status: 400,
      error: "Terms must be accepted before checkout can start.",
    };
  }
  return { ok: true, plan: CHECKOUT_PLANS[planId] };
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
}: {
  planId: CheckoutPlanId;
  priceId: string;
  now: string;
  origin?: string | null;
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
}

/**
 * A purchase must never reduce access a member already has. The sharp
 * case is a Signum member buying Vigil: the old code upserted the single
 * entitlement straight over the bundle. The quieter case is an active
 * Vigil member buying Vigil again, where the incoming row is
 * pending_channel_selection and would wipe the chosen ticker.
 *
 * Upgrades still go through: single to bundle replaces, and a revoked or
 * pending row never blocks a fresh purchase.
 */
export function shouldKeepExistingEntitlement(
  existing: ExistingEntitlement | null | undefined,
  incoming: { plan: string; fulfillmentStatus: string },
): boolean {
  if (!existing) return false;
  const existingStatus = String(
    existing.entitlement_status ?? existing.fulfillment_status ?? "",
  ).trim();
  if (existingStatus !== "active") return false;

  const existingPlan = String(existing.plan_key ?? existing.plan ?? "").trim();
  const existingProduct = String(existing.product_key ?? "").trim();
  // Oculus counts as kept too: checkout sells nothing wider, so a Signum
  // purchase by an Oculus member must not shrink eleven engines to six.
  const existingIsBundle = existingPlan === "bundle" ||
    existingPlan === "full" || existingPlan === "oculus" ||
    existingProduct === CHECKOUT_PLANS.bundle.productKey;

  if (existingIsBundle) return true;
  // Active single: only a bundle purchase may replace it.
  return incoming.plan !== "bundle";
}

export function existingEntitlementTickers(
  existing: ExistingEntitlement | null | undefined,
): string[] {
  if (!existing) return [];
  // A kept bundle is Signum as sold today. Reading the stored row here
  // would put NVDA back in the welcome email of a repeat purchase.
  const plan = String(existing.plan_key ?? existing.plan ?? "").trim();
  const product = String(existing.product_key ?? "").trim();
  if (plan === "bundle" || product === CHECKOUT_PLANS.bundle.productKey) {
    return [...SIGNUM_TICKERS];
  }
  if (Array.isArray(existing.allowed_tickers)) {
    return existing.allowed_tickers.map((t) => String(t).trim()).filter(Boolean);
  }
  const single = String(existing.allowed_ticker ?? "").trim();
  return single ? [single] : [];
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
  const plan = String(existing?.plan_key ?? existing?.plan ?? "").trim();
  const product = String(existing?.product_key ?? "").trim();
  return plan === "bundle" || product === CHECKOUT_PLANS.bundle.productKey
    ? CHECKOUT_PLANS.bundle.displayName
    : CHECKOUT_PLANS.single.displayName;
}
