import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import Stripe from "npm:stripe@18.0.0";

import {
  deriveProductKey,
  ENTITLEMENT_STATUS,
  mapEntitlements,
  normalizeEmail,
  normalizeTicker,
  PRODUCT_KEYS,
} from "../_shared/stripe.ts";
import {
  existingEntitlementDisplayName,
  existingEntitlementTickers,
  FULFILLMENT_EVENT_TYPES,
  PAYMENT_FAILED_STATUS,
  PAYMENT_PENDING_STATUS,
  paymentGate,
  planDisplayName,
  purchaseRows,
  shouldKeepExistingEntitlement,
} from "../_shared/checkout.ts";
import { WELCOME_INVOICE_EMAIL_HTML } from "./welcome-invoice-email.ts";
import { kickMemberChannels, notifyMemberOnTelegram } from "../_shared/kick-member.ts";
import { channelsToClose } from "../_shared/trial.ts";
import { mailApiUrl, sendBcsEmail, trialConvertedEmail } from "../_shared/trial-email.ts";

/**
 * A trial member who pays. The snapshot in bcs_trials is the only record
 * of the eleven channels once the entitlement row changes shape, which
 * is why conversion reads it rather than the row it just overwrote.
 *
 * Signum and Oculus settle here: the difference closes now, and the
 * member hears about it by email and on Telegram. Vigil waits for the
 * pick, because nobody knows which ten to close until they choose;
 * complete_setup closes them, and the trial sweep covers a pick that
 * never comes. An already-expired trial needs no kick at all. Those
 * channels closed on day eight.
 */
async function convertTrial(params: {
  // deno-lint-ignore no-explicit-any
  supabase: any;
  // deno-lint-ignore no-explicit-any
  trial: Record<string, any>;
  userId: string;
  email: string;
  plan: string;
  planName: string;
  keeping: string[];
  pendingChannelSelection: boolean;
  sessionId: string;
  now: string;
}) {
  const { supabase, trial } = params;
  const wasActive = trial.status === "active";
  await supabase.from("bcs_trials").update({
    status: "converted",
    converted_at: params.now,
    converted_plan: params.plan,
    converted_session_id: params.sessionId,
    updated_at: params.now,
  }).eq("id", trial.id);

  if (!wasActive || params.pendingChannelSelection) {
    return { converted: true, closed: [] as string[] };
  }
  const granted: string[] = Array.isArray(trial.granted_tickers) ? trial.granted_tickers : [];
  const closed = channelsToClose(granted, params.keeping);
  const kick = await kickMemberChannels(supabase, {
    userId: params.userId,
    email: params.email,
    tickers: closed,
    reason: "trial_converted",
  });
  await supabase.from("bcs_trials").update({
    kick_result: { reason: "trial_converted", at: params.now, granted, closed, ...kick },
    updated_at: params.now,
  }).eq("id", trial.id);
  const firstName = String(trial.first_name || "").trim() || "there";
  await sendBcsEmail(params.email, trialConvertedEmail({
    firstName,
    planName: params.planName,
    keeping: params.keeping,
    closed,
  }));
  await notifyMemberOnTelegram(
    supabase,
    params.userId,
    params.email,
    closed.length
      ? `You're in on ${params.planName}, thank you. Your trial carried every live engine, so I've closed ${closed.join(", ")} here on purpose. ${params.keeping.join(", ")} stay exactly where you left them.`
      : `You're in on ${params.planName}, thank you. Nothing closes and nothing moves. Every channel you had during the trial is still yours.`,
  );
  return { converted: true, closed };
}

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "content-type, stripe-signature",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });
}

function requireEnv(name: string) {
  const value = Deno.env.get(name);

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function getSupabaseAdminClient() {
  return createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}

function getStripeClient() {
  // STRIPE_API_BASE exists for the integration tests, which serve a local
  // mock of the Stripe API (session retrieve) so the real webhook can run
  // front to back. It is never set in production, same pattern as
  // TELEGRAM_API_BASE.
  const base = String(Deno.env.get("STRIPE_API_BASE") ?? "").trim();
  const url = base ? new URL(base) : null;
  return new Stripe(requireEnv("STRIPE_SECRET_KEY"), {
    apiVersion: "2024-06-20",
    ...(url
      ? {
        host: url.hostname,
        port: url.port ? Number(url.port) : undefined,
        protocol: url.protocol.replace(":", "") as "http" | "https",
      }
      : {}),
  });
}

function getOptionalEnv(name: string) {
  return String(Deno.env.get(name) ?? "").trim();
}

interface PricingInfo {
  originalPriceCents: number;
  amountPaidCents: number;
  discountAmountCents: number;
  couponName: string | null;
  hasDiscount: boolean;
}

function formatCents(cents: number): string {
  const dollars = Math.round(cents) / 100;
  return "$" + dollars.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function extractPricingInfo(session: Stripe.Checkout.Session): PricingInfo {
  const amountPaidCents = session.amount_total ?? 0;
  const discountAmountCents = session.total_details?.amount_discount ?? 0;
  const originalPriceCents = amountPaidCents + discountAmountCents;
  const discounts = session.discounts ?? [];
  let couponName: string | null = null;
  const first = discounts[0];
  if (first && typeof first === "object" && "coupon" in first) {
    const c = (first as { coupon?: unknown }).coupon;
    if (typeof c === "object" && c !== null && "name" in c) {
      const n = String((c as { name?: string }).name ?? "").trim();
      couponName = n || null;
    }
  }
  return {
    originalPriceCents,
    amountPaidCents,
    discountAmountCents,
    couponName,
    hasDiscount: discountAmountCents > 0,
  };
}

async function markProvisioningFailed({
  supabase,
  stripeEventId,
  session,
  userId,
  customerEmail,
  customerName,
  eventType,
  metadata,
  lineItems,
  errorCode,
  now,
}: {
  supabase: ReturnType<typeof getSupabaseAdminClient>;
  stripeEventId: string;
  session: Stripe.Checkout.Session;
  userId: string | null;
  customerEmail: string;
  customerName: string;
  eventType: string;
  metadata: Record<string, unknown>;
  lineItems: Array<Record<string, any>>;
  errorCode: string;
  now: string;
}) {
  const failureMetadata = {
    ...metadata,
    raw_session_metadata: session.metadata ?? {},
    line_item_prices: lineItems.map((item) => ({
      id: item?.price?.id ?? null,
      metadata: item?.price?.metadata ?? {},
      product_metadata: item?.price?.product?.metadata ?? {},
    })),
  };

  const { error: orderError } = await supabase.from("bcs_orders").upsert(
    {
      checkout_session_id: session.id,
      stripe_event_id: stripeEventId,
      payment_intent_id:
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : (session.payment_intent?.id ?? null),
      stripe_customer_id:
        typeof session.customer === "string"
          ? session.customer
          : (session.customer?.id ?? null),
      user_id: userId,
      email: customerEmail || null,
      customer_name: customerName || null,
      fulfillment_status: ENTITLEMENT_STATUS.PROVISIONING_FAILED,
      provisioning_error: errorCode,
      stripe_metadata: failureMetadata,
      updated_at: now,
    },
    { onConflict: "checkout_session_id" },
  );

  if (orderError) {
    throw new Error(
      orderError.message || "Unable to upsert failed bcs_orders state.",
    );
  }

  const { error: provisioningError } = await supabase
    .from("bcs_provisioning_events")
    .insert({
      stripe_event_id: stripeEventId,
      checkout_session_id: session.id,
      user_id: userId,
      email: customerEmail || null,
      event_type: eventType,
      status: ENTITLEMENT_STATUS.PROVISIONING_FAILED,
      payload: {
        errorCode,
        customerName,
        rawMetadata: metadata,
        lineItemPriceIds: lineItems
          .map((item) => String(item?.price?.id ?? "").trim())
          .filter(Boolean),
      },
      processed_at: now,
    });

  if (provisioningError) {
    throw new Error(
      provisioningError.message ||
        "Unable to insert failed bcs_provisioning_events state.",
    );
  }
}

function deriveProductKeyWithFallback({
  metadata,
  lineItems
}: {
  metadata: Record<string, unknown>
  lineItems: Array<Record<string, any>>
}) {
  const fromMetadata = deriveProductKey({ metadata, lineItems })

  if (fromMetadata) {
    return { productKey: fromMetadata, source: 'metadata' }
  }

  // Sessions this site creates always carry product_key metadata. The
  // price ids cover a session that somehow lost it, and they come from
  // the same secrets create-checkout-session sells from, so the fallback
  // can never name a price checkout doesn't offer.
  const priceSecrets: Array<[string, string]> = [
    ['STRIPE_PRICE_SINGLE_CHANNEL', PRODUCT_KEYS.SINGLE_CHANNEL],
    ['STRIPE_PRICE_FULL_BUNDLE', PRODUCT_KEYS.FULL_BUNDLE],
    ['STRIPE_PRICE_OCULUS', PRODUCT_KEYS.OCULUS],
  ]
  const sessionPriceIds = lineItems
    .map((item) => String(item?.price?.id ?? '').trim())
    .filter(Boolean)

  for (const [secretName, productKey] of priceSecrets) {
    const priceId = String(Deno.env.get(secretName) ?? '').trim()
    if (priceId && sessionPriceIds.includes(priceId)) {
      return { productKey, source: 'price_id_fallback' }
    }
  }

  return { productKey: '', source: 'unknown' }
}

async function findAuthUserIdByEmail(supabase: ReturnType<typeof getSupabaseAdminClient>, email: string) {
  const normalizedEmail = normalizeEmail(email)

  if (!normalizedEmail) {
    return null;
  }

  let page = 1;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 200,
    });

    if (error) {
      throw new Error(error.message || "Unable to search auth users by email.");
    }

    const users = data?.users ?? [];
    const match = users.find(
      (user) => normalizeEmail(user.email) === normalizedEmail,
    );

    if (match?.id) {
      return match.id;
    }

    if (users.length < 200) {
      return null;
    }

    page += 1;
  }
}

async function ensureAuthUserForPurchase({
  supabase,
  email,
  customerName,
}: {
  supabase: ReturnType<typeof getSupabaseAdminClient>;
  email: string;
  customerName: string;
}) {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    throw new Error("Customer email is required to create a member account.");
  }

  const existingUserId = await findAuthUserIdByEmail(supabase, normalizedEmail);

  if (existingUserId) {
    return existingUserId;
  }

  const fallbackPassword = crypto.randomUUID();
  const { data, error } = await supabase.auth.admin.createUser({
    email: normalizedEmail,
    email_confirm: true,
    password: fallbackPassword,
    user_metadata: {
      source: "stripe_checkout",
      full_name: String(customerName || "").trim() || null,
    },
  });

  if (error) {
    const message = String(error.message || "").toLowerCase();

    if (
      message.includes("already") ||
      message.includes("exists") ||
      message.includes("registered")
    ) {
      const retryUserId = await findAuthUserIdByEmail(supabase, normalizedEmail);

      if (retryUserId) {
        return retryUserId;
      }
    }

    throw new Error(error.message || "Unable to create Supabase auth user.");
  }

  if (!data?.user?.id) {
    throw new Error("Supabase auth user creation returned no user id.");
  }

  return data.user.id;
}

async function generateSetPasswordLink({
  supabase,
  email,
}: {
  supabase: ReturnType<typeof getSupabaseAdminClient>;
  email: string;
}) {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    return '';
  }

  const redirectTo = getOptionalEnv('APP_SET_PASSWORD_REDIRECT_URL') || requireEnv('APP_LOGIN_URL');

  const { data, error } = await supabase.auth.admin.generateLink({
    type: 'recovery',
    email: normalizedEmail,
    options: { redirectTo },
  });

  if (error) {
    throw new Error(error.message || 'Unable to generate set-password link.');
  }

  return String(data?.properties?.action_link || '').trim();
}

function applyWelcomeTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  let html = template;
  for (const [key, value] of Object.entries(vars)) {
    html = html.split(`{{${key}}}`).join(value);
  }
  return html;
}

function buildFulfillmentEmailHtml({
  purchasedPlan,
  allowedTickers,
  pendingChannelSelection,
  setPasswordLink,
  loginUrl,
  pricingInfo,
  customerName,
  toEmail,
}: {
  purchasedPlan: string;
  allowedTickers: string[];
  pendingChannelSelection: boolean;
  setPasswordLink: string;
  loginUrl: string;
  pricingInfo: PricingInfo;
  customerName: string;
  toEmail: string;
}): string {
  const esc = (value: unknown) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const cleanName = String(customerName || "").trim();
  const fallbackName = String(toEmail || "").split("@")[0] || "Member";
  const memberName = esc(cleanName || fallbackName);
  const firstName = esc(cleanName ? cleanName.split(/\s+/)[0] : "there");

  const tickersLine = allowedTickers.length
    ? allowedTickers.map((t) => esc(t)).join("&nbsp;&nbsp;&middot;&nbsp;&nbsp;")
    : "Pending selection";

  const orderDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const totalPaidHtml = pricingInfo.hasDiscount
    ? `<s style="color:#7E8590;font-size:13px;font-weight:400;">${formatCents(pricingInfo.originalPriceCents)}</s> &nbsp;${formatCents(pricingInfo.amountPaidCents)}`
    : formatCents(pricingInfo.amountPaidCents);

  const activateHref = esc(setPasswordLink || loginUrl);
  const activateNote = setPasswordLink
    ? "Set your password &mdash; takes about 30 seconds."
    : "Use the Forgot Password link on the login page to set your password.";
  const step1Note = setPasswordLink
    ? "Use the button above to set your password."
    : "Use the Forgot Password link on the login page to set your password.";
  const step3Text = pendingChannelSelection
    ? "Pick your ticker from the dashboard, and your Signal Engine starts watching it."
    : "Your invites are on the dashboard once you log in. One channel per ticker on your plan.";

  return applyWelcomeTemplate(WELCOME_INVOICE_EMAIL_HTML, {
    FIRST_NAME: firstName,
    MEMBER_NAME: memberName,
    TICKERS: tickersLine,
    PLAN_NAME: esc(purchasedPlan),
    ORDER_DATE: esc(orderDate),
    ACTIVATE_HREF: activateHref,
    LOGIN_LINK: esc(loginUrl),
    ACTIVATE_NOTE: activateNote,
    STEP1_NOTE: step1Note,
    STEP3_TEXT: step3Text,
    TOTAL_PAID_HTML: totalPaidHtml,
  });
}

function buildFulfillmentEmailText({
  purchasedPlan,
  allowedTickers,
  pendingChannelSelection,
  setPasswordLink,
  loginUrl,
  pricingInfo,
}: {
  purchasedPlan: string;
  allowedTickers: string[];
  pendingChannelSelection: boolean;
  setPasswordLink: string;
  loginUrl: string;
  pricingInfo: PricingInfo;
}): string {
  const tickerSummary = allowedTickers.length
    ? allowedTickers.join(" | ")
    : "Pending selection";
  const passwordLine = setPasswordLink
    ? `   Set password: ${setPasswordLink}`
    : "   Use the Forgot Password link on the login page.";
  const step3Text = pendingChannelSelection
    ? "   Pick your ticker first, and your Signal Engine starts watching it."
    : "   Access your signal channels from the member dashboard.";
  const statusLine = pendingChannelSelection
    ? "\nNote: Your ticker selection is pending. Log in to pick your ticker."
    : "";

  const orderSummaryLines: string[] = [
    `Plan: ${purchasedPlan}`,
    "Access: Lifetime founding membership, one payment, no renewal",
  ];
  if (pricingInfo.hasDiscount) {
    orderSummaryLines.push(
      `Original Price: ${formatCents(pricingInfo.originalPriceCents)}`,
      `Discount${pricingInfo.couponName ? ` (${pricingInfo.couponName})` : ""}: -${formatCents(pricingInfo.discountAmountCents)}`,
    );
  }
  orderSummaryLines.push(
    `Amount Paid: ${formatCents(pricingInfo.amountPaidCents)}`,
    "",
    `Tickers: ${tickerSummary}`,
  );

  return [
    "═══════════════════════════════════════",
    "  BLUE CHIP SIGNALS",
    "  Purchase Confirmation",
    "═══════════════════════════════════════",
    "",
    "Welcome to Blue Chip Signals.",
    "Your membership is confirmed.",
    "",
    "ORDER SUMMARY",
    "─────────────",
    ...orderSummaryLines,
    statusLine,
    "",
    "GETTING STARTED",
    "─────────────",
    "1. Set Your Password",
    passwordLine,
    "",
    "2. Log In to Your Dashboard",
    `   ${loginUrl}`,
    "",
    "3. Join Your Telegram Channels",
    step3Text,
    "",
    "WHAT TO EXPECT THIS WEEK",
    "─────────────",
    "- Alerts on Telegram when a Signal Engine fires. Quiet days stay quiet.",
    "- Each alert includes the entry, the targets, and the stop",
    "- The Algo watches during market hours (9:30 AM - 4:00 PM ET)",
    "",
    "NEED HELP?",
    "─────────────",
    "Email: support@bcs.ad",
    "We typically respond within a few hours on market days.",
    "",
    "─────────────",
    "Blue Chip Signals | bcs.ad",
    "Trading involves risk. Past performance does not guarantee future results.",
    "Stripe will continue sending its separate payment receipt email.",
    "(c) 2026 Blue Chip Signals. All rights reserved.",
  ].join("\n");
}

async function sendFulfillmentEmail({
  toEmail,
  purchasedPlan,
  allowedTickers,
  pendingChannelSelection,
  setPasswordLink,
  pricingInfo,
  customerName,
}: {
  toEmail: string;
  purchasedPlan: string;
  allowedTickers: string[];
  pendingChannelSelection: boolean;
  setPasswordLink: string;
  pricingInfo: PricingInfo;
  customerName: string;
}) {
  const normalizedEmail = normalizeEmail(toEmail);

  if (!normalizedEmail) {
    return;
  }

  const loginUrl = requireEnv("APP_LOGIN_URL");
  const fromEmail = requireEnv("FULFILLMENT_FROM_EMAIL");
  const subject = "Welcome to Blue Chip Signals";

  const text = buildFulfillmentEmailText({
    purchasedPlan,
    allowedTickers,
    pendingChannelSelection,
    setPasswordLink,
    loginUrl,
    pricingInfo,
  });

  const html = buildFulfillmentEmailHtml({
    purchasedPlan,
    allowedTickers,
    pendingChannelSelection,
    setPasswordLink,
    loginUrl,
    pricingInfo,
    customerName,
    toEmail: normalizedEmail,
  });

  const postmarkToken = Deno.env.get("POSTMARK_SERVER_TOKEN");
  const resendApiKey = Deno.env.get("RESEND_API_KEY");

  if (postmarkToken) {
    const response = await fetch(mailApiUrl("postmark"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": postmarkToken,
      },
      body: JSON.stringify({
        From: fromEmail,
        To: normalizedEmail,
        Subject: subject,
        TextBody: text,
        HtmlBody: html,
      }),
    });

    if (!response.ok) {
      throw new Error(`Postmark send failed with ${response.status}.`);
    }

    return;
  }

  if (resendApiKey) {
    const response = await fetch(mailApiUrl("resend"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [normalizedEmail],
        subject,
        text,
        html,
      }),
    });

    if (!response.ok) {
      throw new Error(`Resend send failed with ${response.status}.`);
    }

    return;
  }

  throw new Error(
    "Missing POSTMARK_SERVER_TOKEN or RESEND_API_KEY for fulfillment email delivery.",
  );
}

/**
 * A session whose money hasn't landed (or never will). Record the order so
 * the purchase is visible, grant nothing, and create no account. Bank
 * debit completes the session days before settlement; the
 * async_payment_succeeded event is what eventually fulfills it, and this
 * same order row gets overwritten then.
 */
async function recordUnpaidSession({
  supabase,
  stripeEventId,
  eventType,
  session,
  productKey,
  metadata,
  status,
}: {
  supabase: ReturnType<typeof getSupabaseAdminClient>;
  stripeEventId: string;
  eventType: string;
  session: Stripe.Checkout.Session;
  productKey: string;
  metadata: Record<string, unknown>;
  status: string;
}) {
  const now = new Date().toISOString();
  const customerEmail = normalizeEmail(
    session.customer_details?.email ?? session.customer_email ?? "",
  );
  const customerName = String(
    session.customer_details?.name ?? (session.customer as { name?: string } | null)?.name ?? "",
  ).trim();

  const { error: orderError } = await supabase.from("bcs_orders").upsert(
    {
      checkout_session_id: session.id,
      stripe_event_id: stripeEventId,
      payment_intent_id: typeof session.payment_intent === "string"
        ? session.payment_intent
        : (session.payment_intent?.id ?? null),
      stripe_customer_id: typeof session.customer === "string"
        ? session.customer
        : (session.customer?.id ?? null),
      email: customerEmail || null,
      customer_email: customerEmail || null,
      customer_name: customerName || null,
      product_key: productKey || null,
      amount_total: session.amount_total ?? 0,
      currency: session.currency ?? "usd",
      payment_status: session.payment_status ?? null,
      fulfillment_status: status,
      provisioning_error: status === PAYMENT_FAILED_STATUS
        ? "async_payment_failed"
        : null,
      stripe_metadata: metadata,
      updated_at: now,
    },
    { onConflict: "checkout_session_id" },
  );
  if (orderError) {
    throw new Error(orderError.message || "Unable to record the unpaid bcs_orders row.");
  }

  const { error: eventError } = await supabase.from("bcs_provisioning_events").insert({
    stripe_event_id: stripeEventId,
    checkout_session_id: session.id,
    event_type: eventType,
    status,
    payload: {
      customerEmail,
      productKey: productKey || null,
      paymentStatus: session.payment_status ?? null,
    },
  });
  if (eventError) {
    throw new Error(eventError.message || "Unable to record the unpaid provisioning event.");
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return jsonResponse({ ok: true });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const rawBody = await request.text();

  // Verify the signature outside the fulfillment try/catch: a bad signature is
  // a 400 the sender should not retry, not a 500 fulfillment failure Stripe
  // redelivers for days. Mirrors stripe-lifecycle.
  let event;
  let stripe: Stripe;
  try {
    const signature = request.headers.get("stripe-signature") || "";
    stripe = getStripeClient();
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      requireEnv("STRIPE_WEBHOOK_SECRET"),
    );
  } catch (err) {
    return jsonResponse(
      { error: `Signature verification failed: ${(err as Error).message}` },
      400,
    );
  }

  try {

    if (!(FULFILLMENT_EVENT_TYPES as readonly string[]).includes(event.type)) {
      return jsonResponse({ received: true, ignored: true, type: event.type });
    }

    const supabase = getSupabaseAdminClient();
    const stripeEventId = String(event.id || "").trim();

    const { data: existingEvent, error: existingEventError } = await supabase
      .from("bcs_provisioning_events")
      .select("id, stripe_event_id")
      .eq("stripe_event_id", stripeEventId)
      .maybeSingle();

    if (existingEventError) {
      throw new Error(
        existingEventError.message ||
          "Unable to check provisioning event idempotency.",
      );
    }

    if (existingEvent) {
      return jsonResponse({ received: true, duplicate: true, stripeEventId });
    }

    const session = await stripe.checkout.sessions.retrieve(
      String(event.data.object.id),
      {
        expand: [
          "line_items.data.price.product",
          "customer",
          "discounts",
          "discounts.coupon",
        ],
      },
    );

    const pricingInfo = extractPricingInfo(session);

    const metadata = session.metadata ?? {}
    const lineItems = session.line_items?.data ?? []
    const { productKey, source: productSource } = deriveProductKeyWithFallback({ metadata, lineItems })

    // Money first. A completed form with unpaid status is a bank debit
    // still settling, not a member; access waits for the async success
    // event, and an async failure records itself and grants nothing.
    const gate = paymentGate(event.type, session.payment_status);
    if (gate === "pending" || gate === "failed") {
      const status = gate === "failed" ? PAYMENT_FAILED_STATUS : PAYMENT_PENDING_STATUS;
      await recordUnpaidSession({
        supabase,
        stripeEventId,
        eventType: event.type,
        session,
        productKey,
        metadata,
        status,
      });
      return jsonResponse({ received: true, status, stripeEventId });
    }

    if (!productKey) {
      const now = new Date().toISOString()
      await supabase.from('bcs_orders').upsert({
        checkout_session_id: session.id,
        stripe_event_id: stripeEventId,
        payment_intent_id: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
        stripe_customer_id: typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null,
        customer_email: normalizeEmail(session.customer_details?.email ?? session.customer_email ?? ''),
        customer_name: String(session.customer_details?.name ?? session.customer?.name ?? '').trim() || null,
        fulfillment_status: ENTITLEMENT_STATUS.PROVISIONING_FAILED,
        provisioning_error: 'unknown_product_key',
        stripe_metadata: {
          metadata,
          lineItems: lineItems.map((item) => ({
            priceId: item?.price?.id ?? null,
            description: item?.description ?? null
          }))
        },
        updated_at: now
      }, { onConflict: 'checkout_session_id' })

      await supabase.from('bcs_provisioning_events').insert({
        stripe_event_id: stripeEventId,
        checkout_session_id: session.id,
        event_type: event.type,
        status: ENTITLEMENT_STATUS.PROVISIONING_FAILED,
        payload: {
          error: 'unknown_product_key',
          metadata,
          lineItems: lineItems.map((item) => ({
            priceId: item?.price?.id ?? null,
            description: item?.description ?? null
          }))
        }
      })

      return jsonResponse({
        received: true,
        status: 'provisioning_failed_unknown_product',
        stripeEventId
      })
    }

    console.log('stripe-checkout-fulfillment product derived', { stripeEventId, productKey, productSource })

    // Edit the product metadata lookup in _shared/stripe.ts if Stripe price/product metadata changes.
    const requestedTickerFromStripe = normalizeTicker(
      metadata.ticker
      ?? metadata.allowed_ticker
      ?? metadata.allowedTicker
      ?? metadata.single_channel_ticker
      ?? lineItems[0]?.price?.metadata?.ticker
      ?? lineItems[0]?.price?.product?.metadata?.ticker
    )
    // Single-channel: always require ticker on welcome-setup (ignore Stripe metadata).
    // Otherwise a default ticker on the Price/Product activates access before the user chooses.
    const tickerForEntitlement = productKey === PRODUCT_KEYS.SINGLE_CHANNEL
      ? ""
      : requestedTickerFromStripe;
    const entitlement = mapEntitlements({ productKey, ticker: tickerForEntitlement })
    const customerEmail = normalizeEmail(session.customer_details?.email ?? session.customer_email ?? '')
    const customerName = String(session.customer_details?.name ?? session.customer?.name ?? '').trim()
    const userId = await ensureAuthUserForPurchase({
      supabase,
      email: customerEmail,
      customerName,
    })
    const now = new Date().toISOString()

    if (!entitlement.plan || !entitlement.fulfillmentStatus || !productKey) {
      console.warn("stripe-checkout-fulfillment invalid entitlement payload", {
        stripeEventId,
        checkoutSessionId: session.id,
        productKey,
        entitlement,
      });

      await markProvisioningFailed({
        supabase,
        stripeEventId,
        session,
        userId,
        customerEmail,
        customerName,
        eventType: event.type,
        metadata,
        lineItems,
        errorCode: "unknown_product_key",
        now,
      });

      return jsonResponse({
        received: true,
        status: "provisioning_failed_unknown_product",
      });
    }

    // A purchase never reduces access, and a wider one upgrades the one
    // entitlement row in place. A Signum member who buys Vigil keeps
    // Signum, a Signum or Vigil member who buys Oculus lands on plan
    // 'full' at the eleven live engines, an Oculus member keeps Oculus
    // whatever they buy next, and a repeat Vigil purchase keeps the
    // chosen ticker. The order always records what they paid for; only
    // the entitlement and channel-access writes wait on this decision,
    // so nobody ends up with a second entitlement.
    const { data: existingEntitlement, error: existingEntitlementError } = await supabase
      .from("bcs_entitlements")
      .select("plan, plan_key, product_key, entitlement_status, fulfillment_status, allowed_ticker, allowed_tickers, trial_started_at, trial_ends_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (existingEntitlementError) {
      throw new Error(
        existingEntitlementError.message || "Unable to check the existing entitlement.",
      );
    }

    const keepExisting = shouldKeepExistingEntitlement(existingEntitlement, entitlement);
    const effectiveTickers = keepExisting
      ? existingEntitlementTickers(existingEntitlement)
      : entitlement.allowedTickers;
    const effectiveStatus = keepExisting
      ? ENTITLEMENT_STATUS.ACTIVE
      : entitlement.fulfillmentStatus;
    const effectivePlanName = keepExisting
      ? existingEntitlementDisplayName(existingEntitlement)
      : planDisplayName(productKey);

    const orderRow = {
      checkout_session_id: session.id,
      stripe_event_id: stripeEventId,
      payment_intent_id:
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : (session.payment_intent?.id ?? null),
      stripe_customer_id:
        typeof session.customer === "string"
          ? session.customer
          : (session.customer?.id ?? null),
      user_id: userId,
      email: customerEmail,
      customer_email: customerEmail,
      customer_name: customerName || null,
      product_key: productKey,
      plan_key: entitlement.plan,
      requested_ticker: requestedTickerFromStripe || null,
      allowed_tickers: entitlement.allowedTickers,
      amount_total: session.amount_total ?? 0,
      currency: session.currency ?? "usd",
      payment_status: session.payment_status ?? null,
      fulfillment_status: effectiveStatus,
      // A retried event must be able to clear a failure an earlier attempt
      // stamped here, or a fulfilled order keeps reading as broken.
      provisioning_error: null,
      stripe_metadata: metadata,
      updated_at: now,
    };

    const { entitlementRow, accessRow } = purchaseRows({
      userId,
      email: customerEmail,
      productKey,
      entitlement,
      checkoutSessionId: session.id,
      now,
    });

    const { error: orderError } = await supabase
      .from("bcs_orders")
      .upsert(orderRow, { onConflict: "checkout_session_id" });

    if (orderError) {
      throw new Error(orderError.message || "Unable to upsert bcs_orders.");
    }

    if (!keepExisting) {
      const { error: entitlementError } = await supabase
        .from("bcs_entitlements")
        .upsert(entitlementRow, { onConflict: userId ? "user_id" : "email" });

      if (entitlementError) {
        throw new Error(
          entitlementError.message || "Unable to upsert bcs_entitlements.",
        );
      }
    }

    if (userId && !keepExisting) {
      const { error: accessError } = await supabase
        .from('bcs_channel_access')
        .upsert(accessRow, { onConflict: 'user_id' })

      if (accessError) {
        throw new Error(accessError.message || 'Unable to upsert bcs_channel_access.')
      }
    }

    // Conversion runs after the paid rows land and before the welcome
    // email, so a redelivery that has to redo this finds the ledger
    // already converted and closes nothing a second time.
    const { data: trialRow } = await supabase.from("bcs_trials").select("*")
      .eq("email", customerEmail).maybeSingle();
    const trialConversion = trialRow && trialRow.status !== "converted" && !keepExisting
      ? await convertTrial({
        supabase,
        trial: trialRow,
        userId,
        email: customerEmail,
        plan: entitlement.plan,
        planName: effectivePlanName,
        keeping: entitlement.allowedTickers,
        pendingChannelSelection: entitlement.pendingChannelSelection,
        sessionId: session.id,
        now,
      })
      : null;

    const eventRow = {
      stripe_event_id: stripeEventId,
      checkout_session_id: session.id,
      user_id: userId,
      event_type: event.type,
      status: effectiveStatus,
      payload: {
        customerEmail,
        customerName,
        productKey,
        requestedTickerFromStripe,
        allowedTickers: effectiveTickers,
        pendingChannelSelection: keepExisting ? false : entitlement.pendingChannelSelection,
        keptExistingEntitlement: keepExisting,
        trialConversion,
        paymentStatus: session.payment_status ?? null
      }
    }

    const setPasswordLink = await generateSetPasswordLink({
      supabase,
      email: customerEmail,
    });

    // The welcome email goes out before the idempotency row lands. The old
    // order inserted the event first, so one email failure meant every
    // Stripe redelivery short-circuited as a duplicate and the member
    // never got their password link. Now a failed email returns 500,
    // Stripe redelivers, and the upserts above simply run again. The
    // trade is narrow and in the right direction: if the email lands and
    // the event insert then fails, the redelivery sends a second welcome
    // email instead of none.
    await sendFulfillmentEmail({
      toEmail: customerEmail,
      purchasedPlan: effectivePlanName,
      allowedTickers: effectiveTickers,
      pendingChannelSelection: keepExisting ? false : entitlement.pendingChannelSelection,
      setPasswordLink,
      pricingInfo,
      customerName,
    });

    const { error: provisioningError } = await supabase
      .from("bcs_provisioning_events")
      .insert(eventRow);

    if (provisioningError) {
      throw new Error(
        provisioningError.message ||
          "Unable to insert bcs_provisioning_events.",
      );
    }

    return jsonResponse({
      received: true,
      fulfilled: true,
      stripeEventId,
      fulfillmentStatus: effectiveStatus,
    });
  } catch (error) {
    const message = String(
      error instanceof Error
        ? error.message
        : error || "Stripe fulfillment failed.",
    );
    console.error("stripe-checkout-fulfillment failed", {
      error: message,
      rawBody,
    });

    try {
      const parsed = JSON.parse(rawBody);
      const sessionId = String(parsed?.data?.object?.id ?? "").trim();
      const eventId = String(parsed?.id ?? "").trim();

      if (sessionId) {
        const supabase = getSupabaseAdminClient();

        await supabase.from("bcs_orders").upsert(
          {
            checkout_session_id: sessionId,
            stripe_event_id: eventId || null,
            fulfillment_status: ENTITLEMENT_STATUS.PROVISIONING_FAILED,
            provisioning_error: message,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "checkout_session_id" },
        );
      }
    } catch {
      // Best-effort failure state only; signature verification errors may not contain JSON.
    }

    return jsonResponse({ received: true, error: message }, 500);
  }
});
