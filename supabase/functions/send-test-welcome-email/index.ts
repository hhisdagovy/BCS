import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { corsHeaders, mergeCors } from "../_shared/cors.ts";
import { SIGNUM_TICKERS } from "../_shared/tickers.ts";
import { WELCOME_INVOICE_EMAIL_HTML } from "../stripe-checkout-fulfillment/welcome-invoice-email.ts";

// The test email shows the bundle as sold, so it reads the roster
// instead of carrying its own copy of it.
const TEST_TICKERS = [...SIGNUM_TICKERS];

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required env ${name}`);
  return value;
}

function getSupabaseAdmin() {
  return createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

function getJwtClient() {
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  return createClient(
    requireEnv("SUPABASE_URL"),
    (anonKey && anonKey.trim()) || requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

function normalizeEmail(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applyTemplate(template: string, vars: Record<string, string>) {
  let html = template;
  for (const [key, value] of Object.entries(vars)) {
    html = html.split(`{{${key}}}`).join(value);
  }
  return html;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: mergeCors({ "Content-Type": "application/json" }),
  });
}

async function assertSiteStaff(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
) {
  const { data, error } = await supabaseAdmin
    .from("bcs_site_staff")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!error && data?.user_id) return;

  const { data: prof } = await supabaseAdmin
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  const role = String(prof?.role || "").toLowerCase();
  if (["admin", "staff", "owner", "super_admin", "superadmin"].includes(role)) return;

  throw new Error("Forbidden: admin or site staff only.");
}

function buildTestHtml({ toEmail, loginUrl }: { toEmail: string; loginUrl: string }) {
  const baseUrl = loginUrl.replace(/\/login\.html?$/i, "");
  const activateHref = `${baseUrl}/reset-password.html?test=welcome-render`;
  const orderDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  return applyTemplate(WELCOME_INVOICE_EMAIL_HTML, {
    FIRST_NAME: "Test",
    MEMBER_NAME: "Test Member",
    TICKERS: TEST_TICKERS.map(escapeHtml).join("&nbsp;&nbsp;&middot;&nbsp;&nbsp;"),
    PLAN_NAME: "Full Bundle",
    ORDER_DATE: escapeHtml(orderDate),
    ACTIVATE_HREF: escapeHtml(activateHref),
    LOGIN_LINK: escapeHtml(loginUrl),
    ACTIVATE_NOTE: "Test render only. This link is not tied to a customer purchase.",
    STEP1_NOTE: "This is a rendering test for the welcome email template.",
    STEP3_TEXT: "This test email verifies layout across inboxes. No Telegram access is changed.",
    TOTAL_PAID_HTML: "$0.00",
  }).replace(
    "This email confirms your purchase.",
    `This is a test welcome email sent to ${escapeHtml(toEmail)}. No purchase, account, or access changes were made.`,
  );
}

function buildTestText({ loginUrl }: { loginUrl: string }) {
  return [
    "BLUE CHIP SIGNALS",
    "Welcome Email Rendering Test",
    "",
    "This is a test welcome email. No purchase, account, password, entitlement, or Telegram access changes were made.",
    "",
    "If the HTML does not render, this plain-text fallback confirms the message was delivered correctly.",
    "",
    `Dashboard: ${loginUrl}`,
    "Support: support@bcs.ad",
  ].join("\n");
}

async function sendViaProvider({
  toEmail,
  subject,
  html,
  text,
}: {
  toEmail: string;
  subject: string;
  html: string;
  text: string;
}) {
  const fromEmail = requireEnv("FULFILLMENT_FROM_EMAIL");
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
        To: toEmail,
        Subject: subject,
        TextBody: text,
        HtmlBody: html,
      }),
    });
    if (!response.ok) throw new Error(`Postmark send failed with ${response.status}.`);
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
        to: [toEmail],
        subject,
        text,
        html,
      }),
    });
    if (!response.ok) throw new Error(`Resend send failed with ${response.status}.`);
    return;
  }

  throw new Error("Missing POSTMARK_SERVER_TOKEN or RESEND_API_KEY for email delivery.");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    if (!token) return jsonResponse({ error: "Missing Authorization header." }, 401);

    const body = await request.json().catch(() => ({}));
    const toEmail = normalizeEmail(body?.email);
    if (!toEmail || !toEmail.includes("@")) {
      return jsonResponse({ error: "A valid recipient email is required." }, 400);
    }

    const supabaseAdmin = getSupabaseAdmin();
    const jwtClient = getJwtClient();
    const { data: userData, error: userErr } = await jwtClient.auth.getUser(token);
    if (userErr || !userData?.user?.id) {
      return jsonResponse({ error: userErr?.message || "Invalid session." }, 401);
    }
    await assertSiteStaff(supabaseAdmin, userData.user.id);

    const loginUrl = Deno.env.get("APP_LOGIN_URL") || "https://bluechipsignals.online/login.html";
    await sendViaProvider({
      toEmail,
      subject: "[TEST] Welcome to Blue Chip Signals",
      html: buildTestHtml({ toEmail, loginUrl }),
      text: buildTestText({ loginUrl }),
    });

    return jsonResponse({ ok: true, message: `Test welcome email sent to ${toEmail}.` });
  } catch (error) {
    console.error("send-test-welcome-email error", error);
    const message = error instanceof Error ? error.message : String(error || "Server error");
    return jsonResponse({ error: message }, 400);
  }
});
