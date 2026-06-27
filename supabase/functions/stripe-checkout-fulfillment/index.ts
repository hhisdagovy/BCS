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
  return new Stripe(requireEnv("STRIPE_SECRET_KEY"), {
    apiVersion: "2024-06-20",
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

function deriveProductKeyFromPriceId(lineItems: Array<Record<string, any>>) {
  const singleChannelPriceId = getOptionalEnv("STRIPE_PRICE_SINGLE_CHANNEL");
  const fullBundlePriceId = getOptionalEnv("STRIPE_PRICE_FULL_BUNDLE");

  for (const item of lineItems) {
    const priceId = String(item?.price?.id ?? "").trim();

    if (!priceId) {
      continue;
    }

    if (singleChannelPriceId && priceId === singleChannelPriceId) {
      return PRODUCT_KEYS.SINGLE_CHANNEL;
    }

    if (fullBundlePriceId && priceId === fullBundlePriceId) {
      return PRODUCT_KEYS.FULL_BUNDLE;
    }
  }

  return "";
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

  const singlePriceId = String(Deno.env.get('STRIPE_PRICE_SINGLE_CHANNEL') ?? '').trim()
  const bundlePriceId = String(Deno.env.get('STRIPE_PRICE_FULL_BUNDLE') ?? '').trim()
  const sessionPriceIds = lineItems
    .map((item) => String(item?.price?.id ?? '').trim())
    .filter(Boolean)

  if (singlePriceId && sessionPriceIds.includes(singlePriceId)) {
    return { productKey: PRODUCT_KEYS.SINGLE_CHANNEL, source: 'price_id_fallback' }
  }

  if (bundlePriceId && sessionPriceIds.includes(bundlePriceId)) {
    return { productKey: PRODUCT_KEYS.FULL_BUNDLE, source: 'price_id_fallback' }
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

  const isBundle = purchasedPlan.toLowerCase().includes("bundle");
  const planDisplayName = isBundle ? "Full Bundle" : "Single Channel";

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

  const activateHref = setPasswordLink || loginUrl;
  const activateNote = setPasswordLink
    ? "Set your password &mdash; takes about 30 seconds."
    : "Use the Forgot Password link on the login page to set your password.";
  const step1Note = setPasswordLink
    ? "Use the button above to set your password."
    : "Use the Forgot Password link on the login page to set your password.";
  const step3Text = pendingChannelSelection
    ? "Select your ticker from the dashboard, then your Telegram channel access activates."
    : "Your invites are on the dashboard once you log in. One channel per ticker on your plan.";

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="X-UA-Compatible" content="IE=edge" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<meta name="format-detection" content="telephone=no" />
<title>Welcome to Blue Chip Signals</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<![endif]-->
<style>
  body, table, td, a { -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table, td { mso-table-lspace:0pt; mso-table-rspace:0pt; }
  img { -ms-interpolation-mode:bicubic; border:0; line-height:100%; outline:none; text-decoration:none; }
  body { margin:0; padding:0; width:100% !important; height:100% !important; }
  a { text-decoration:none; }
  :root { color-scheme:light dark; supported-color-schemes:light dark; }
  u + .bcs-body .band  { background-color:#0E1318 !important; }
  u + .bcs-body .vault { background-color:#0B0E12 !important; }
  u + .bcs-body .card  { background-color:#FFFFFF !important; }
  u + .bcs-body .stone { background-color:#F2EEE6 !important; }
  u + .bcs-body .cream { background-color:#FAF6EC !important; }
  [data-ogsc] .band    { background-color:#0E1318 !important; }
  [data-ogsc] .vault   { background-color:#0B0E12 !important; }
  [data-ogsc] .card    { background-color:#FFFFFF !important; }
  [data-ogsc] .stone   { background-color:#F2EEE6 !important; }
  [data-ogsc] .cream   { background-color:#FAF6EC !important; }
  [data-ogsc] .ink     { color:#1C2128 !important; }
  [data-ogsc] .ink-mid { color:#43484F !important; }
  [data-ogsc] .ink-soft{ color:#8A8579 !important; }
  [data-ogsc] .on-dark { color:#FFFFFF !important; }
  [data-ogsc] .on-gold { color:#C7B488 !important; }
  @media only screen and (max-width:600px){
    .bcs-container { width:100% !important; }
    .bcs-pad { padding-left:24px !important; padding-right:24px !important; }
    .bcs-btn a { display:block !important; width:auto !important; }
    .bcs-h1 { font-size:30px !important; }
    .bcs-name { font-size:22px !important; }
  }
</style>
</head>
<body class="bcs-body" style="margin:0; padding:0; background-color:#F2EEE6;">
<div style="display:none; font-size:1px; line-height:1px; max-height:0; max-width:0; opacity:0; overflow:hidden; mso-hide:all; font-family:Helvetica,Arial,sans-serif;">
  Your membership card is ready. Set your password and your first signals land in Telegram.
  &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
</div>
<table role="presentation" class="stone" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F2EEE6" style="background-color:#F2EEE6;">
  <tr>
    <td align="center" style="padding:36px 16px;">
      <table role="presentation" class="bcs-container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px;">
        <tr>
          <td class="card" bgcolor="#FFFFFF" style="background-color:#FFFFFF; border:1px solid #E6DDC9; border-radius:16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" style="padding:34px 24px 0 24px;">
                  <span style="display:inline-block; padding:6px 16px; background-color:#FAF6EC; border:1px solid #E1D2AE; border-radius:20px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:10px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#9C8A5F;">&#10003;&nbsp; Membership Confirmed</span>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" align="center" style="padding:18px 44px 0 44px;">
                  <h1 class="ink bcs-h1" style="margin:0; font-family:Georgia,'Times New Roman',serif; font-size:34px; font-weight:400; color:#1C2128; letter-spacing:0.2px; line-height:1.18;">Welcome, ${firstName}.</h1>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" align="center" style="padding:13px 54px 0 54px;">
                  <p class="ink-mid" style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:15px; color:#43484F; line-height:1.65;">
                    You&rsquo;ve joined the room where the Algo does the watching. Here is your membership.
                  </p>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" style="padding:26px 40px 0 40px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0B0E12" class="vault" style="background-color:#0B0E12; border:1px solid #B3A17D; border-radius:14px; border-top:3px solid #B3A17D;">
                    <tr>
                      <td style="padding:22px 24px 22px 24px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td align="left" style="font-family:Georgia,'Times New Roman',serif; font-size:12px; letter-spacing:3px; text-transform:uppercase; color:#C7B488;" class="on-gold">Blue Chip Signals</td>
                            <td align="right" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:9px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#7E8A93;" class="on-gold">&#9670;&nbsp; Active</td>
                          </tr>
                        </table>
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;">
                          <tr>
                            <td bgcolor="#B3A17D" style="width:38px; height:27px; background-color:#B3A17D; border-radius:5px; font-size:1px; line-height:1px;">&nbsp;</td>
                          </tr>
                        </table>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;">
                          <tr>
                            <td style="font-family:'SF Mono','Roboto Mono',Consolas,'Courier New',monospace; font-size:14px; letter-spacing:3px; line-height:1.7; color:#E2CFB5;" class="on-gold">${tickersLine}</td>
                          </tr>
                        </table>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
                          <tr>
                            <td align="left" valign="bottom" style="width:58%;">
                              <p style="margin:0 0 3px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:8px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#6E7A85;" class="on-gold">Member</p>
                              <p class="bcs-name on-dark" style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:19px; font-weight:600; letter-spacing:1px; color:#FFFFFF; line-height:1.2;">${memberName}</p>
                            </td>
                            <td align="right" valign="bottom" style="width:42%;">
                              <p style="margin:0 0 3px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:8px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#6E7A85;" class="on-gold">Membership</p>
                              <p class="on-gold" style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; letter-spacing:0.5px; color:#C7B488; line-height:1.2;">${planDisplayName}</p>
                            </td>
                          </tr>
                        </table>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;">
                          <tr>
                            <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:9px; letter-spacing:1px; text-transform:uppercase; color:#5C6770;" class="on-gold">Member since ${orderDate}</td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td class="bcs-btn" align="center" style="padding:28px 24px 4px 24px;">
                  <!--[if mso]>
                  <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${activateHref}" style="height:50px;v-text-anchor:middle;width:264px;" arcsize="14%" fillcolor="#0E1318" stroke="f">
                  <center style="color:#E2CFB5;font-family:sans-serif;font-size:15px;font-weight:bold;letter-spacing:0.5px;">Activate My Membership</center>
                  </v:roundrect>
                  <![endif]-->
                  <!--[if !mso]><!-->
                  <a href="${activateHref}" style="background-color:#0E1318; color:#E2CFB5; display:inline-block; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:15px; font-weight:700; letter-spacing:0.5px; line-height:50px; text-align:center; text-decoration:none; width:264px; border-radius:8px; border:1px solid #B3A17D;">Activate My Membership</a>
                  <!--<![endif]-->
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:10px 24px 0 24px;">
                  <p class="ink-soft" style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; color:#8A8579;">${activateNote}</p>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" style="padding:30px 60px 0 60px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
                    <td bgcolor="#ECE4D3" style="background-color:#ECE4D3; height:1px; font-size:1px; line-height:1px;">&nbsp;</td>
                    <td style="width:30px; text-align:center; font-family:Georgia,serif; font-size:11px; color:#C2AE80; line-height:1;">&#9670;</td>
                    <td bgcolor="#ECE4D3" style="background-color:#ECE4D3; height:1px; font-size:1px; line-height:1px;">&nbsp;</td>
                  </tr></table>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" align="center" style="padding:26px 36px 0 36px;">
                  <p style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; font-weight:700; color:#9C8A5F; letter-spacing:2px; text-transform:uppercase;">Two Minutes to Live</p>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" style="padding:20px 40px 0 40px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="width:42px;">
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                          <td bgcolor="#B3A17D" align="center" style="width:30px; height:30px; background-color:#B3A17D; border-radius:15px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; color:#0E1318; line-height:30px; text-align:center;">1</td>
                        </tr></table>
                      </td>
                      <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; padding-bottom:18px;">
                        <p class="ink" style="margin:0 0 3px 0; font-size:16px; font-weight:600; color:#1C2128; line-height:1.4;">Activate your membership</p>
                        <p class="ink-mid" style="margin:0; font-size:14px; color:#5A5F66; line-height:1.6;">${step1Note}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" style="padding:0 40px 0 40px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="width:42px;">
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                          <td bgcolor="#B3A17D" align="center" style="width:30px; height:30px; background-color:#B3A17D; border-radius:15px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; color:#0E1318; line-height:30px; text-align:center;">2</td>
                        </tr></table>
                      </td>
                      <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; padding-bottom:18px;">
                        <p class="ink" style="margin:0 0 9px 0; font-size:16px; font-weight:600; color:#1C2128; line-height:1.4;">Log in to your dashboard</p>
                        <!--[if mso]>
                        <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${loginUrl}" style="height:42px;v-text-anchor:middle;width:200px;" arcsize="14%" fillcolor="#FFFFFF" strokecolor="#B3A17D" strokeweight="1px">
                        <center style="color:#7A6A3F;font-family:sans-serif;font-size:14px;font-weight:bold;letter-spacing:0.5px;">Log In to Dashboard</center>
                        </v:roundrect>
                        <![endif]-->
                        <!--[if !mso]><!-->
                        <a href="${loginUrl}" style="background-color:#FFFFFF; border:1px solid #B3A17D; color:#7A6A3F; display:inline-block; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; letter-spacing:0.5px; line-height:40px; text-align:center; text-decoration:none; width:200px; border-radius:7px;">Log In to Dashboard</a>
                        <!--<![endif]-->
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" style="padding:0 40px 6px 40px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="width:42px;">
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                          <td bgcolor="#B3A17D" align="center" style="width:30px; height:30px; background-color:#B3A17D; border-radius:15px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; color:#0E1318; line-height:30px; text-align:center;">3</td>
                        </tr></table>
                      </td>
                      <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                        <p class="ink" style="margin:0 0 3px 0; font-size:16px; font-weight:600; color:#1C2128; line-height:1.4;">Join your Telegram channels</p>
                        <p class="ink-mid" style="margin:0; font-size:14px; color:#5A5F66; line-height:1.6;">${step3Text}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" style="padding:30px 36px 0 36px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FAF6EC" class="cream" style="background-color:#FAF6EC; border:1px solid #ECE1C9; border-radius:12px;">
                    <tr>
                      <td style="padding:18px 22px 4px 22px;">
                        <p style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; font-weight:700; color:#9C8A5F; letter-spacing:2px; text-transform:uppercase;">What to Expect</p>
                      </td>
                    </tr>
                    <tr>
                      <td class="ink-mid" style="padding:8px 22px 20px 22px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; color:#43484F; line-height:1.9;">
                        <span style="color:#B3A17D;">&#9670;</span>&nbsp; 2 to 4 algorithmic signals delivered daily via Telegram<br />
                        <span style="color:#B3A17D;">&#9670;</span>&nbsp; Each signal includes entry price, stop loss, and take profit levels<br />
                        <span style="color:#B3A17D;">&#9670;</span>&nbsp; The Algo generates signals during market hours, 9:30 AM to 4:00 PM ET<br />
                        <span style="color:#B3A17D;">&#9670;</span>&nbsp; Real-time alerts so you never miss a move
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" style="padding:18px 36px 0 36px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E6DDC9; border-radius:12px;">
                    <tr>
                      <td style="padding:18px 22px 0 22px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; font-weight:700; color:#9C8A5F; letter-spacing:2px; text-transform:uppercase;">Receipt</td>
                            <td align="right" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; color:#8A8579; letter-spacing:1px;">${orderDate}</td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:6px 22px 14px 22px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td class="ink-soft" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; color:#8A8579; padding:9px 0; vertical-align:top;">Plan</td>
                            <td class="ink" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:15px; color:#1C2128; padding:9px 0; text-align:right; vertical-align:top; font-weight:600;">${planDisplayName}</td>
                          </tr>
                          <tr><td colspan="2" bgcolor="#F0E9DA" style="border-bottom:1px solid #F0E9DA; font-size:1px; line-height:1px;">&nbsp;</td></tr>
                          <tr>
                            <td class="ink-soft" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; color:#8A8579; padding:9px 0; vertical-align:top;">Billing</td>
                            <td class="ink" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; color:#1C2128; padding:9px 0; text-align:right; vertical-align:top;">Annual <span style="color:#8A8579; font-size:12px;">renews unless canceled</span></td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td bgcolor="#0E1318" class="band" style="background-color:#0E1318; padding:14px 22px; border-bottom-left-radius:12px; border-bottom-right-radius:12px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; color:#C7B488; letter-spacing:1px; text-transform:uppercase;">Total Paid</td>
                            <td align="right" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:18px; color:#FFFFFF; font-weight:700;">${totalPaidHtml}</td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" align="center" style="padding:30px 44px 36px 44px;">
                  <p class="ink" style="margin:0 0 4px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:16px; color:#1C2128; font-weight:600;">Questions? We&rsquo;re one reply away.</p>
                  <a href="mailto:support@bluechipsignals.online" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; color:#9C8A5F; text-decoration:underline;">support@bluechipsignals.online</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:22px 24px 8px 24px;">
            <p style="margin:0 0 4px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; color:#7A7263;">Blue Chip Signals</p>
            <a href="https://bluechipsignals.online" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; color:#9C8A5F; text-decoration:none;">bluechipsignals.online</a>
            <p style="margin:14px 0 0 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; color:#9A927E; line-height:1.6;">
              This email confirms your purchase. Trading involves risk. Past performance does not guarantee future results.
            </p>
            <p style="margin:10px 0 0 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; color:#9A927E; line-height:1.6;">
              Stripe will continue sending its separate payment receipt email.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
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
  const isBundle = purchasedPlan.toLowerCase().includes("bundle");
  const planDisplayName = isBundle ? "Full Bundle" : "Single Channel";
  const tickerSummary = allowedTickers.length
    ? allowedTickers.join(" | ")
    : "Pending selection";
  const passwordLine = setPasswordLink
    ? `   Set password: ${setPasswordLink}`
    : "   Use the Forgot Password link on the login page.";
  const step3Text = pendingChannelSelection
    ? "   Select your ticker first, then your channel access will be activated."
    : "   Access your signal channels from the member dashboard.";
  const statusLine = pendingChannelSelection
    ? "\nNote: Your ticker selection is pending. Log in to choose your channel."
    : "";

  const orderSummaryLines: string[] = [
    `Plan: ${planDisplayName}`,
    "Access: Annual Membership - renews unless canceled",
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
    "- 2-4 algorithmic signals delivered daily via Telegram",
    "- Each signal includes entry price, stop loss, and take profit levels",
    "- Signals during market hours (9:30 AM - 4:00 PM ET)",
    "- Real-time alerts so you never miss a move",
    "",
    "NEED HELP?",
    "─────────────",
    "Email: support@bluechipsignals.online",
    "We typically respond within a few hours on market days.",
    "",
    "─────────────",
    "Blue Chip Signals | bluechipsignals.online",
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
    const response = await fetch("https://api.postmarkapp.com/email", {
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
    const response = await fetch("https://api.resend.com/emails", {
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

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return jsonResponse({ ok: true });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const rawBody = await request.text();

  try {
    const signature = request.headers.get("stripe-signature") || "";
    const stripe = getStripeClient();
    const event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      requireEnv("STRIPE_WEBHOOK_SECRET"),
    );

    if (event.type !== "checkout.session.completed") {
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
      fulfillment_status: entitlement.fulfillmentStatus,
      stripe_metadata: metadata,
      updated_at: now,
    };

    const entitlementRow = {
      user_id: userId,
      email: customerEmail,
      product_key: productKey,
      plan_key: entitlement.plan,
      plan: entitlement.plan,
      allowed_ticker: entitlement.allowedTicker || null,
      allowed_tickers: entitlement.allowedTickers,
      fulfillment_status: entitlement.fulfillmentStatus,
      entitlement_status: entitlement.fulfillmentStatus,
      checkout_session_id: session.id,
      updated_at: now,
    };

    const accessRow = {
      user_id: userId,
      entitlement_status: entitlement.fulfillmentStatus,
      telegram_channels: entitlement.allowedTickers,
      updated_at: now
    }

    const { error: orderError } = await supabase
      .from("bcs_orders")
      .upsert(orderRow, { onConflict: "checkout_session_id" });

    if (orderError) {
      throw new Error(orderError.message || "Unable to upsert bcs_orders.");
    }

    const { error: entitlementError } = await supabase
      .from("bcs_entitlements")
      .upsert(entitlementRow, { onConflict: userId ? "user_id" : "email" });

    if (entitlementError) {
      throw new Error(
        entitlementError.message || "Unable to upsert bcs_entitlements.",
      );
    }

    if (userId) {
      const { error: accessError } = await supabase
        .from('bcs_channel_access')
        .upsert(accessRow, { onConflict: 'user_id' })

      if (accessError) {
        throw new Error(accessError.message || 'Unable to upsert bcs_channel_access.')
      }
    }

    const eventRow = {
      stripe_event_id: stripeEventId,
      checkout_session_id: session.id,
      user_id: userId,
      event_type: event.type,
      status: entitlement.fulfillmentStatus,
      payload: {
        customerEmail,
        customerName,
        productKey,
        requestedTickerFromStripe,
        allowedTickers: entitlement.allowedTickers,
        pendingChannelSelection: entitlement.pendingChannelSelection
      }
    }

    const { error: provisioningError } = await supabase
      .from("bcs_provisioning_events")
      .insert(eventRow);

    if (provisioningError) {
      throw new Error(
        provisioningError.message ||
          "Unable to insert bcs_provisioning_events.",
      );
    }

    const setPasswordLink = await generateSetPasswordLink({
      supabase,
      email: customerEmail,
    });

    await sendFulfillmentEmail({
      toEmail: customerEmail,
      purchasedPlan:
        productKey === PRODUCT_KEYS.FULL_BUNDLE
          ? "Full Bundle"
          : "Single Channel",
      allowedTickers: entitlement.allowedTickers,
      pendingChannelSelection: entitlement.pendingChannelSelection,
      setPasswordLink,
      pricingInfo,
      customerName,
    });

    return jsonResponse({
      received: true,
      fulfilled: true,
      stripeEventId,
      fulfillmentStatus: entitlement.fulfillmentStatus,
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
