import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import Stripe from "npm:stripe@18.0.0";

import { ENTITLEMENT_STATUS, normalizeEmail } from "../_shared/stripe.ts";
import { grantedTickers } from "../_shared/entitlements.ts";
import { refundRevokesEntitlement } from "../_shared/checkout.ts";
import { kickFromGrantedChannels } from "../_shared/telegram.ts";

/**
 * Stripe subscription lifecycle webhook.
 *
 * Separate endpoint from stripe-checkout-fulfillment so the working money path
 * is never touched. Subscribe THIS endpoint to:
 *   customer.subscription.deleted
 *   customer.subscription.updated
 *   invoice.payment_failed
 *   charge.refunded
 *   charge.dispute.created
 *
 * On a lapse it sets bcs_entitlements.entitlement_status = 'revoked' (which the
 * member-onboarding function treats as no access) and kicks the member from
 * the Telegram channels they were granted, via the bot.
 *
 * Required secrets: STRIPE_SECRET_KEY, STRIPE_LIFECYCLE_WEBHOOK_SECRET,
 * SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_SUPPORT_BOT_TOKEN,
 * TELEGRAM_CHAT_ID_<TICKER>.
 */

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
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function getSupabaseAdmin() {
  return createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

function getStripe() {
  // Pin to the same API version as stripe-checkout-fulfillment for consistent
  // event shapes; cast because the pinned SDK's types track a newer default.
  return new Stripe(requireEnv("STRIPE_SECRET_KEY"), { apiVersion: "2024-06-20" as Stripe.StripeConfig["apiVersion"] });
}

type Supa = ReturnType<typeof getSupabaseAdmin>;

interface ResolvedTarget {
  entitlement: Record<string, any> | null;
  userId: string | null;
  email: string | null;
}

/** Resolve which member a Stripe event belongs to, trying the cheapest lookup
 *  first: direct on the entitlement, then via the recorded order. */
async function resolveTarget(
  supabase: Supa,
  { customerId, paymentIntentId, subscriptionId, email }: {
    customerId?: string | null;
    paymentIntentId?: string | null;
    subscriptionId?: string | null;
    email?: string | null;
  },
): Promise<ResolvedTarget> {
  const tryEntitlement = async (column: string, value: string) => {
    const { data } = await supabase
      .from("bcs_entitlements")
      .select("*")
      .eq(column, value)
      .maybeSingle();
    return data ?? null;
  };

  if (subscriptionId) {
    const ent = await tryEntitlement("stripe_subscription_id", subscriptionId);
    if (ent) return { entitlement: ent, userId: ent.user_id ?? null, email: ent.email ?? null };
  }
  if (customerId) {
    const ent = await tryEntitlement("stripe_customer_id", customerId);
    if (ent) return { entitlement: ent, userId: ent.user_id ?? null, email: ent.email ?? null };
  }

  // Fall back to the order record, which always captures the Stripe ids.
  let orderQuery = supabase.from("bcs_orders").select("user_id, email, customer_email").limit(1);
  if (customerId) orderQuery = orderQuery.eq("stripe_customer_id", customerId);
  else if (paymentIntentId) orderQuery = orderQuery.eq("payment_intent_id", paymentIntentId);
  else orderQuery = orderQuery.eq("id", "00000000-0000-0000-0000-000000000000");

  const { data: orders } = await orderQuery.order("created_at", { ascending: false });
  const order = Array.isArray(orders) ? orders[0] : null;

  const resolvedEmail = normalizeEmail(order?.email || order?.customer_email || email || "");
  const userId = order?.user_id ?? null;

  let ent: Record<string, any> | null = null;
  if (userId) ent = await tryEntitlement("user_id", userId);
  if (!ent && resolvedEmail) ent = await tryEntitlement("email", resolvedEmail);

  return { entitlement: ent, userId: userId ?? ent?.user_id ?? null, email: resolvedEmail || null };
}

/** Kick the member from exactly the channels they were granted, and log
 *  each channel, failures included. */
async function kickGrantedChannels(
  supabase: Supa,
  target: ResolvedTarget,
  reason: string,
) {
  const { userId, email } = target;
  if (!userId && !email) return { kicked: 0, skipped: "no user" };

  let linkQuery = supabase.from("bcs_telegram_links").select("telegram_user_id, user_id").limit(1);
  linkQuery = userId ? linkQuery.eq("user_id", userId) : linkQuery.eq("email", email);
  const { data: links } = await linkQuery;
  const link = Array.isArray(links) ? links[0] : null;

  if (!link?.telegram_user_id) {
    // Member never linked their Telegram identity, so there is no user id
    // to ban. DB access is already revoked, which stops the bot minting
    // them anything new, but a channel they joined before linking can
    // only be cleaned up by hand. Say so in the logs.
    console.error(`telegram kick SKIPPED reason=${reason}: member has no linked telegram_user_id`);
    return { kicked: 0, skipped: "no telegram link" };
  }

  const { data: channelAccess } = userId
    ? await supabase.from("bcs_channel_access").select("telegram_channels").eq("user_id", userId).maybeSingle()
    : { data: null };
  const tickers = grantedTickers(target.entitlement, channelAccess?.telegram_channels);

  return kickFromGrantedChannels(tickers, Number(link.telegram_user_id), async (result) => {
    await supabase.from("bcs_telegram_actions").insert({
      user_id: userId,
      telegram_user_id: link.telegram_user_id,
      ticker: result.ticker,
      action: "kick",
      status: result.ok ? "ok" : "error",
      reason,
      detail: result.ok ? {} : { description: result.description ?? null },
    });
  });
}

/**
 * The order a charge belongs to, by payment intent. Every checkout mints
 * its own Stripe customer, so the customer alone can't say which purchase
 * was refunded; the payment intent can.
 */
async function orderForPaymentIntent(supabase: Supa, paymentIntentId: string | null) {
  if (!paymentIntentId) return null;
  const { data } = await supabase
    .from("bcs_orders")
    .select("plan_key, product_key, checkout_session_id")
    .eq("payment_intent_id", paymentIntentId)
    .limit(1);
  return Array.isArray(data) ? data[0] ?? null : null;
}

/**
 * Refunding a purchase the member has upgraded past leaves the upgrade
 * standing. Without this, refunding an old Signum charge after an Oculus
 * purchase revoked Oculus and kicked eleven channels, because revoke
 * only ever knew the member, not which order the money belonged to.
 */
async function supersededOrder(
  supabase: Supa,
  paymentIntentId: string | null,
  target: ResolvedTarget,
): Promise<boolean> {
  const order = await orderForPaymentIntent(supabase, paymentIntentId);
  if (!order) return false;
  return !refundRevokesEntitlement(order, target.entitlement);
}

async function revokeAccess(
  supabase: Supa,
  target: ResolvedTarget,
  reason: string,
  ids: { customerId?: string | null; subscriptionId?: string | null },
) {
  if (!target.entitlement) {
    return { revoked: false, note: "no matching entitlement" };
  }
  if (String(target.entitlement.entitlement_status).toLowerCase() === ENTITLEMENT_STATUS.REVOKED) {
    // Still run the kick. A redelivered event is the only retry a failed
    // kick ever gets, and ban-then-unban on somebody already out is a
    // no-op Telegram reports as fine.
    const tg = await kickGrantedChannels(supabase, target, reason);
    return { revoked: true, alreadyRevoked: true, telegram: tg };
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("bcs_entitlements")
    .update({
      entitlement_status: ENTITLEMENT_STATUS.REVOKED,
      revoked_at: now,
      revocation_reason: reason,
      stripe_customer_id: ids.customerId ?? target.entitlement.stripe_customer_id ?? null,
      stripe_subscription_id: ids.subscriptionId ?? target.entitlement.stripe_subscription_id ?? null,
      updated_at: now,
    })
    .eq("id", target.entitlement.id);

  if (error) throw new Error(error.message || "Failed to revoke entitlement.");

  const tg = await kickGrantedChannels(supabase, target, reason);
  return { revoked: true, telegram: tg };
}

/** Re-activate an entitlement that had been revoked when a subscription
 *  becomes active again (e.g. payment recovered). */
async function reactivateAccess(supabase: Supa, target: ResolvedTarget, ids: { customerId?: string | null; subscriptionId?: string | null }) {
  if (!target.entitlement) return { reactivated: false };
  const status = String(target.entitlement.entitlement_status).toLowerCase();
  const now = new Date().toISOString();

  // Always keep the subscription id current.
  const update: Record<string, unknown> = {
    stripe_customer_id: ids.customerId ?? target.entitlement.stripe_customer_id ?? null,
    stripe_subscription_id: ids.subscriptionId ?? target.entitlement.stripe_subscription_id ?? null,
    updated_at: now,
  };

  if (status === ENTITLEMENT_STATUS.REVOKED) {
    update.entitlement_status = ENTITLEMENT_STATUS.ACTIVE;
    update.revoked_at = null;
    update.revocation_reason = null;
  }

  await supabase.from("bcs_entitlements").update(update).eq("id", target.entitlement.id);
  return { reactivated: status === ENTITLEMENT_STATUS.REVOKED };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({ ok: true });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const rawBody = await request.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      request.headers.get("stripe-signature") || "",
      requireEnv("STRIPE_LIFECYCLE_WEBHOOK_SECRET"),
    );
  } catch (err) {
    return jsonResponse({ error: `Signature verification failed: ${(err as Error).message}` }, 400);
  }

  const supabase = getSupabaseAdmin();

  try {
    switch (event.type) {
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;
        const target = await resolveTarget(supabase, { customerId, subscriptionId: sub.id });
        const result = await revokeAccess(supabase, target, "subscription_canceled", { customerId, subscriptionId: sub.id });
        return jsonResponse({ received: true, type: event.type, ...result });
      }

      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;
        const target = await resolveTarget(supabase, { customerId, subscriptionId: sub.id });
        // Terminal-ish states revoke; a return to active reinstates.
        if (sub.status === "canceled" || sub.status === "unpaid") {
          const result = await revokeAccess(supabase, target, `subscription_${sub.status}`, { customerId, subscriptionId: sub.id });
          return jsonResponse({ received: true, type: event.type, status: sub.status, ...result });
        }
        if (sub.status === "active" || sub.status === "trialing") {
          const result = await reactivateAccess(supabase, target, { customerId, subscriptionId: sub.id });
          return jsonResponse({ received: true, type: event.type, status: sub.status, ...result });
        }
        return jsonResponse({ received: true, type: event.type, status: sub.status, ignored: true });
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        // Only revoke once Stripe has exhausted its automatic retries.
        if (invoice.next_payment_attempt !== null) {
          return jsonResponse({ received: true, type: event.type, deferred: "retry pending" });
        }
        const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id ?? null;
        // The invoice->subscription link moved across Stripe API versions; read
        // defensively from both the legacy field and the newer nested location.
        const rawSub = (invoice as any).subscription
          ?? (invoice as any).parent?.subscription_details?.subscription
          ?? null;
        const subscriptionId = typeof rawSub === "string" ? rawSub : rawSub?.id ?? null;
        const target = await resolveTarget(supabase, { customerId, subscriptionId, email: invoice.customer_email });
        const result = await revokeAccess(supabase, target, "payment_failed_final", { customerId, subscriptionId });
        return jsonResponse({ received: true, type: event.type, ...result });
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        // Only a full refund revokes; partial refunds keep access.
        if (charge.amount_refunded < charge.amount) {
          return jsonResponse({ received: true, type: event.type, partial: true, ignored: true });
        }
        const customerId = typeof charge.customer === "string" ? charge.customer : charge.customer?.id ?? null;
        const paymentIntentId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id ?? null;
        const target = await resolveTarget(supabase, { customerId, paymentIntentId });
        if (await supersededOrder(supabase, paymentIntentId, target)) {
          return jsonResponse({ received: true, type: event.type, superseded: true, ignored: true });
        }
        const result = await revokeAccess(supabase, target, "refunded", { customerId });
        return jsonResponse({ received: true, type: event.type, ...result });
      }

      case "charge.dispute.created": {
        const dispute = event.data.object as Stripe.Dispute;
        const paymentIntentId = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id ?? null;
        const target = await resolveTarget(supabase, { paymentIntentId });
        if (await supersededOrder(supabase, paymentIntentId, target)) {
          return jsonResponse({ received: true, type: event.type, superseded: true, ignored: true });
        }
        const result = await revokeAccess(supabase, target, "chargeback", {});
        return jsonResponse({ received: true, type: event.type, ...result });
      }

      default:
        return jsonResponse({ received: true, ignored: true, type: event.type });
    }
  } catch (err) {
    console.error("stripe-lifecycle error:", (err as Error).message);
    return jsonResponse({ error: (err as Error).message }, 500);
  }
});
