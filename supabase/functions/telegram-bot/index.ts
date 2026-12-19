import { createClient } from "npm:@supabase/supabase-js@2.57.4";

import { entitledTickers } from "../_shared/entitlements.ts";
import {
  approveJoinRequest,
  declineJoinRequest,
  mintInvites,
  sendMessage,
  tickerForChatId,
} from "../_shared/telegram.ts";

/**
 * Telegram bot webhook.
 *
 * Identity linking is the whole point: to kick a specific member later, we need
 * their numeric telegram_user_id. We capture it here. The member opens
 *   t.me/<bot>?start=<token>
 * (the token comes from the dashboard "Connect Telegram" button, minted by
 * member-onboarding). Pressing Start sends "/start <token>" to the bot with
 * their user id, which we store against their account.
 *
 * Secure this endpoint by setting a secret when you register the webhook:
 *   setWebhook(url, secret_token=<TELEGRAM_WEBHOOK_SECRET>)
 * Telegram then sends it back in the X-Telegram-Bot-Api-Secret-Token header.
 *
 * Once the identity is stored, the bot mints this member a single-use,
 * expiring invite link for each channel their purchase covers and sends
 * them here. It does not read shared links out of secrets anymore. That
 * needs the bot to be a channel admin with "Add subscribers"; without it
 * the mint fails, the failure lands in the logs and in
 * bcs_telegram_actions, and the member is told which channels are
 * missing rather than handed a shorter list in silence.
 *
 * Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_SUPPORT_BOT_TOKEN,
 * TELEGRAM_WEBHOOK_SECRET, TELEGRAM_CHAT_ID_<TICKER>.
 */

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

type Supa = ReturnType<typeof getSupabaseAdmin>;


async function loadEntitlement(supabase: Supa, userId: string | null, email: string | null) {
  if (userId) {
    const { data } = await supabase.from("bcs_entitlements").select("*").eq("user_id", userId).maybeSingle();
    if (data) return data;
  }
  if (email) {
    const { data } = await supabase.from("bcs_entitlements").select("*").eq("email", email).maybeSingle();
    if (data) return data;
  }
  return null;
}

async function handleStart(supabase: Supa, token: string, from: Record<string, any>) {
  const chatId = from.id;
  const { data: link } = await supabase
    .from("bcs_telegram_links")
    .select("*")
    .eq("link_token", token)
    .maybeSingle();

  if (!link) {
    await sendMessage(chatId, "This connect link is invalid or expired. Open your dashboard and tap <b>Connect Telegram</b> again.");
    return;
  }

  const now = new Date().toISOString();
  const username = typeof from.username === "string" && from.username.trim()
    ? from.username.trim()
    : null;

  // Always refresh identity on connect/relink — usernames can change on Telegram.
  await supabase
    .from("bcs_telegram_links")
    .update({
      telegram_user_id: from.id,
      telegram_username: username,
      status: "linked",
      linked_at: link.linked_at || now,
      updated_at: now,
    })
    .eq("id", link.id);

  await supabase.from("bcs_telegram_actions").insert({
    user_id: link.user_id,
    telegram_user_id: from.id,
    action: "link",
    status: "ok",
    reason: "deep_link_start",
  });

  const entitlement = await loadEntitlement(supabase, link.user_id, link.email);
  const tickers = entitledTickers(entitlement);

  if (!tickers.length) {
    await sendMessage(chatId, "Your account is connected. Once your channel access is active you'll get your join links here.");
    return;
  }

  const { links, failures } = await mintInvites(tickers);
  for (const minted of links) {
    await supabase.from("bcs_telegram_actions").insert({
      user_id: link.user_id,
      telegram_user_id: from.id,
      ticker: minted.ticker,
      action: "invite",
      status: "ok",
      reason: "deep_link_start",
    });
  }
  for (const failure of failures) {
    await supabase.from("bcs_telegram_actions").insert({
      user_id: link.user_id,
      telegram_user_id: from.id,
      ticker: failure.ticker,
      action: "invite",
      status: "error",
      reason: "deep_link_start",
      detail: { description: failure.description },
    });
  }

  const lines = links.map((l) => `• <a href="${l.url}">${l.ticker} signals</a>`).join("\n");
  const missing = failures.length
    ? `\n\nI couldn't create your ${failures.map((f) => f.ticker).join(", ")} link${failures.length > 1 ? "s" : ""} just now. That one is on us, not your account. Message @BCSSupport and we'll get you in.`
    : "";
  await sendMessage(
    chatId,
    links.length
      ? `You're connected to Blue Chip Signals. Each link below works once and expires in a day, so tap through now; reconnecting from your dashboard makes fresh ones.\n\n${lines}${missing}`
      : `You're connected to Blue Chip Signals.${missing}`,
  );
}

async function handleJoinRequest(supabase: Supa, joinRequest: Record<string, any>) {
  const fromId = joinRequest.from?.id;
  const chatId = joinRequest.chat?.id;
  if (!fromId || !chatId) return;

  const { data: link } = await supabase
    .from("bcs_telegram_links")
    .select("*")
    .eq("telegram_user_id", fromId)
    .maybeSingle();

  if (link) {
    const joinUsername = typeof joinRequest.from?.username === "string" && joinRequest.from.username.trim()
      ? joinRequest.from.username.trim()
      : null;
    if (joinUsername !== (link.telegram_username || null)) {
      await supabase
        .from("bcs_telegram_links")
        .update({
          telegram_username: joinUsername,
          updated_at: new Date().toISOString(),
        })
        .eq("id", link.id);
    }
  }

  const entitlement = link ? await loadEntitlement(supabase, link.user_id, link.email) : null;
  // The channel being asked for decides this, not whether the member
  // holds something somewhere. The old check was "any entitlement at
  // all", so one Vigil channel bought approval into every channel whose
  // join link the member could get hold of.
  const ticker = tickerForChatId(String(chatId));
  const allowed = Boolean(ticker) && entitledTickers(entitlement).includes(ticker);
  if (!ticker) {
    console.error(`telegram join request for an unconfigured chat id; declining (user=${fromId})`);
  }

  const result = allowed
    ? await approveJoinRequest(String(chatId), Number(fromId))
    : await declineJoinRequest(String(chatId), Number(fromId));
  // Telegram's answer, not our intention. This used to log "ok" for five
  // approvals the bot had no rights to make.
  if (!result.ok) {
    console.error(
      `telegram join request ${allowed ? "approve" : "decline"} FAILED ticker=${ticker || "unknown"}: ${result.description ?? "unknown"}`,
    );
  }

  await supabase.from("bcs_telegram_actions").insert({
    user_id: link?.user_id ?? null,
    telegram_user_id: fromId,
    ticker: ticker || null,
    action: "approve",
    status: !result.ok ? "error" : allowed ? "ok" : "declined",
    reason: "chat_join_request",
    detail: result.ok ? {} : { description: result.description ?? null, allowed },
  });
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405 });
  }

  // Verify the request really came from Telegram.
  const secret = request.headers.get("x-telegram-bot-api-secret-token") || "";
  if (secret !== requireEnv("TELEGRAM_WEBHOOK_SECRET")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }

  let update: Record<string, any>;
  try {
    update = await request.json();
  } catch {
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }

  const supabase = getSupabaseAdmin();

  try {
    if (update.message?.text && update.message.from) {
      const text = String(update.message.text).trim();
      const match = text.match(/^\/start\s+(\S+)/);
      if (match) {
        await handleStart(supabase, match[1], update.message.from);
      } else if (text === "/start") {
        await sendMessage(update.message.from.id, "Welcome to Blue Chip Signals. Open your dashboard and tap <b>Connect Telegram</b> to link your account.");
      }
    } else if (update.chat_join_request) {
      await handleJoinRequest(supabase, update.chat_join_request);
    }
  } catch (err) {
    console.error("telegram-bot error:", (err as Error).message);
    // Always 200 so Telegram does not retry-storm us on a transient error.
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
});
