// send-password-reset — delivers recovery links via Resend (same path as checkout
// fulfillment). Supabase Auth's built-in /auth/v1/recover mailer is separate and
// fails when project SMTP is not configured ("Error sending recovery email").

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { corsHeaders, mergeCors } from "../_shared/cors.ts";

const RESET_TEMPLATE = await Deno.readTextFile(
  new URL("../_shared/reset-password-email.html", import.meta.url),
);

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required env ${name}`);
  return value;
}

function getOptionalEnv(name: string) {
  const value = Deno.env.get(name);
  return value && value.trim() ? value.trim() : "";
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: mergeCors({ "Content-Type": "application/json" }),
  });
}

function normalizeEmail(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function getSupabaseAdmin() {
  return createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

function getFromEmail() {
  return (
    getOptionalEnv("PASSWORD_RESET_FROM_EMAIL") ||
    getOptionalEnv("FULFILLMENT_FROM_EMAIL") ||
    "support@bluechipsignals.online"
  );
}

function getRedirectTo(bodyRedirect: unknown) {
  const fromBody = String(bodyRedirect ?? "").trim();
  if (fromBody && /^https?:\/\//i.test(fromBody)) return fromBody;
  return (
    getOptionalEnv("APP_SET_PASSWORD_REDIRECT_URL") ||
    getOptionalEnv("APP_LOGIN_URL")?.replace(/\/login\.html?$/i, "/reset-password.html") ||
    "https://bluechipsignals.online/reset-password.html"
  );
}

async function generateRecoveryLink(email: string, redirectTo: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo },
  });
  if (error) return "";
  return String(data?.properties?.action_link || "").trim();
}

async function sendViaResend({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}) {
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) {
    throw new Error("RESEND_API_KEY is not configured on the Edge Function.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: getFromEmail(),
      to: [to],
      subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Resend send failed (${response.status})${detail ? `: ${detail.slice(0, 240)}` : ""}`);
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body?.email);
    if (!email || !email.includes("@")) {
      return jsonResponse({ error: "A valid email is required." }, 400);
    }

    const redirectTo = getRedirectTo(body?.redirectTo);
    const resetLink = await generateRecoveryLink(email, redirectTo);

    if (resetLink) {
      const html = RESET_TEMPLATE.split("{{RESET_LINK}}").join(resetLink);
      const text = [
        "Reset your Blue Chip Signals password:",
        resetLink,
        "",
        "This link expires in 60 minutes. If you did not request this, ignore this email.",
      ].join("\n");

      await sendViaResend({
        to: email,
        subject: "Reset your Blue Chip Signals password",
        html,
        text,
      });
    }

    // Generic success — do not reveal whether the address exists.
    return jsonResponse({
      ok: true,
      message: "If an account exists for that email, a reset link has been sent.",
    }, 200);
  } catch (error) {
    console.error("send-password-reset error", error);
    const message = error instanceof Error ? error.message : String(error || "Server error");
    return jsonResponse({ error: message }, 500);
  }
});