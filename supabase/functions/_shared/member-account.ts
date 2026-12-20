/**
 * Finding or creating the auth user behind a member, plus the
 * set-password link. stripe-checkout-fulfillment grew these first and
 * still carries its own copy on the money path; trial-signup uses this
 * one rather than a third transcription. The shapes match on purpose:
 * email confirmed, a random password nobody ever sees, and a recovery
 * link as the only way in. We never email a password.
 */

// deno-lint-ignore no-explicit-any
type Supa = any;

import { normalizeEmail } from "./trial.ts";

export async function findAuthUserByEmail(supabase: Supa, email: string) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message || "Unable to search auth users by email.");
    const users = data?.users ?? [];
    // deno-lint-ignore no-explicit-any
    const match = users.find((user: any) => normalizeEmail(user.email) === normalized);
    if (match?.id) return match;
    if (users.length < 200) return null;
    page += 1;
  }
}

export async function createAuthUser(
  supabase: Supa,
  params: { email: string; metadata: Record<string, unknown> },
) {
  const { data, error } = await supabase.auth.admin.createUser({
    email: normalizeEmail(params.email),
    email_confirm: true,
    password: crypto.randomUUID(),
    user_metadata: params.metadata,
  });
  if (error) {
    const message = String(error.message || "").toLowerCase();
    if (message.includes("already") || message.includes("exists") || message.includes("registered")) {
      const retry = await findAuthUserByEmail(supabase, params.email);
      if (retry) return retry;
    }
    throw new Error(error.message || "Unable to create Supabase auth user.");
  }
  if (!data?.user?.id) throw new Error("Supabase auth user creation returned no user id.");
  return data.user;
}

export async function generateSetPasswordLink(supabase: Supa, email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  if (!normalized) return "";
  const redirectTo = String(Deno.env.get("APP_SET_PASSWORD_REDIRECT_URL") ?? "").trim() ||
    String(Deno.env.get("APP_LOGIN_URL") ?? "").trim();
  if (!redirectTo) throw new Error("Missing required environment variable: APP_LOGIN_URL");
  const { data, error } = await supabase.auth.admin.generateLink({
    type: "recovery",
    email: normalized,
    options: { redirectTo },
  });
  if (error) throw new Error(error.message || "Unable to generate set-password link.");
  return String(data?.properties?.action_link || "").trim();
}

/** The bot deep link for a member, minting their link token when they
 *  don't have one yet. Same token member-onboarding reuses later, so the
 *  email link and the dashboard button open the same conversation. */
export async function ensureTelegramDeepLink(
  supabase: Supa,
  userId: string,
  email: string,
): Promise<string> {
  const botUsername = String(Deno.env.get("TELEGRAM_SUPPORT_BOT_USERNAME") || "").trim();
  const { data: existing } = await supabase
    .from("bcs_telegram_links").select("*").eq("user_id", userId).maybeSingle();
  let link = existing;
  if (!link) {
    const token = crypto.randomUUID().replace(/-/g, "");
    const { data: created, error } = await supabase
      .from("bcs_telegram_links")
      .insert({ user_id: userId, email: normalizeEmail(email), link_token: token })
      .select("*").single();
    if (error) throw new Error(error.message || "Unable to create Telegram link token.");
    link = created;
  }
  return botUsername && link?.link_token
    ? `https://t.me/${botUsername}?start=${link.link_token}`
    : "";
}
