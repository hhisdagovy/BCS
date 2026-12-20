import Stripe from "npm:stripe@18.0.0";

import {
  buildCheckoutSessionParams,
  checkoutCorsOrigin,
  createRateLimiter,
  isCheckoutSessionId,
  planIdForProductKey,
  validateCreateCheckoutBody,
} from "../_shared/checkout.ts";

/**
 * The pricing sheet's server half.
 *
 *   POST { plan: "single" | "bundle" | "oculus", terms_accepted: true,
 *          email?: string }  (email only prefills Stripe, so a trial
 *          member converts instead of becoming a second identity)
 *     -> { clientSecret, publishableKey } for Stripe Embedded Checkout
 *   GET  ?session_id=cs_...
 *     -> { status, payment_status, plan } for the return landing
 *
 * The browser chooses a plan id and nothing else. Price ids live in
 * function secrets, product keys and terms metadata are decided in
 * _shared/checkout.ts, and fulfillment stays where it always was: the
 * stripe-checkout-fulfillment webhook reads metadata.product_key off the
 * session this function creates, exactly as it did for Payment Links.
 *
 * Required secrets: STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY,
 * STRIPE_PRICE_SINGLE_CHANNEL, STRIPE_PRICE_FULL_BUNDLE,
 * STRIPE_PRICE_OCULUS. A missing one is a
 * 503 naming the secret (name only), checked before any session exists,
 * so a half-configured deploy fails closed and says why.
 *
 * The publishable key rides in the response because config injection
 * allowlists files and keys; this function already holds Stripe config, so
 * it's the honest place for the one public key the browser needs.
 */

const limiter = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "content-type";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function json(origin: string | null, payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: corsHeaders(origin) });
}

function secret(name: string): string {
  return String(Deno.env.get(name) ?? "").trim();
}

function stripeClient(): Stripe {
  // Same pin as stripe-checkout-fulfillment. The ui_mode value in
  // _shared/checkout.ts belongs to this API version; move them together.
  return new Stripe(secret("STRIPE_SECRET_KEY"), { apiVersion: "2024-06-20" });
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0].trim() ||
    request.headers.get("cf-connecting-ip") ||
    "unknown";
}

async function createSession(request: Request, origin: string | null) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json(origin, { error: "Expected application/json." }, 415);
  }
  const raw = await request.text();
  if (raw.length > 1024) {
    return json(origin, { error: "Request too large." }, 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(origin, { error: "Body isn't valid JSON." }, 400);
  }

  const validated = validateCreateCheckoutBody(body);
  if (!validated.ok) return json(origin, { error: validated.error }, validated.status);
  const plan = validated.plan;

  // Every secret is checked before Stripe hears about this, so a missing
  // publishable key never leaves an orphan session behind a 503.
  for (const name of ["STRIPE_SECRET_KEY", "STRIPE_PUBLISHABLE_KEY", plan.priceEnv]) {
    if (!secret(name)) {
      console.error("create-checkout-session is missing a secret", { name });
      return json(
        origin,
        { error: "Checkout isn't configured yet.", missing_secret: name },
        503,
      );
    }
  }

  if (!limiter.allow(clientKey(request), Date.now())) {
    return json(origin, { error: "Too many checkout attempts. Wait a few minutes." }, 429);
  }

  const session = await stripeClient().checkout.sessions.create(
    buildCheckoutSessionParams({
      planId: plan.planId,
      priceId: secret(plan.priceEnv),
      now: new Date().toISOString(),
      origin,
      email: validated.email || undefined,
    }),
  );

  if (!session.client_secret) {
    console.error("create-checkout-session got no client secret", { id: session.id });
    return json(origin, { error: "Stripe didn't return a checkout session." }, 502);
  }

  return json(origin, {
    clientSecret: session.client_secret,
    publishableKey: secret("STRIPE_PUBLISHABLE_KEY"),
  });
}

async function sessionStatus(url: URL, origin: string | null) {
  const sessionId = url.searchParams.get("session_id") ?? "";
  if (!isCheckoutSessionId(sessionId)) {
    return json(origin, { error: "Unknown checkout session." }, 404);
  }
  if (!secret("STRIPE_SECRET_KEY")) {
    return json(
      origin,
      { error: "Checkout isn't configured yet.", missing_secret: "STRIPE_SECRET_KEY" },
      503,
    );
  }

  let session: Stripe.Checkout.Session;
  try {
    session = await stripeClient().checkout.sessions.retrieve(sessionId);
  } catch {
    return json(origin, { error: "Unknown checkout session." }, 404);
  }

  // Only sessions this sheet created answer here, and only with status.
  // No email, no amount, no customer: the return page doesn't need them.
  if (session.metadata?.source !== "pricing_sheet") {
    return json(origin, { error: "Unknown checkout session." }, 404);
  }
  return json(origin, {
    status: session.status,
    payment_status: session.payment_status,
    plan: planIdForProductKey(session.metadata?.product_key) || null,
  });
}

Deno.serve(async (request) => {
  const origin = checkoutCorsOrigin(request.headers.get("origin"));
  if (origin === false) {
    return json(null, { error: "Origin not allowed." }, 403);
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  try {
    if (request.method === "POST") return await createSession(request, origin);
    if (request.method === "GET") return await sessionStatus(new URL(request.url), origin);
    return json(origin, { error: "Method not allowed." }, 405);
  } catch (error) {
    // Stripe errors can carry account detail. The log gets the message,
    // the browser gets a plain line it can act on.
    console.error("create-checkout-session failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return json(origin, { error: "Checkout couldn't start. Try again in a moment." }, 502);
  }
});
