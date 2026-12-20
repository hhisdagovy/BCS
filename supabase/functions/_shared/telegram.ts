/**
 * Telegram Bot API helpers shared by the telegram-bot, stripe-lifecycle,
 * and admin-delete-member functions. The support bot must be an
 * administrator in every channel with both "Add subscribers" (Telegram
 * calls it can_invite_users, and minting an invite link needs it) and
 * "Remove subscribers" (can_restrict_members, for the kick). Posting
 * rights buy neither one. As of December 18th, 2026 the bot is an admin
 * in no channel at all, which is why invites used to be static links
 * pasted into secrets by hand and every kick would have failed.
 *
 * Required secrets:
 *   TELEGRAM_SUPPORT_BOT_TOKEN           the @BotFather token
 *   TELEGRAM_CHAT_ID_<TICKER>    numeric channel id per ticker, e.g.
 *                                TELEGRAM_CHAT_ID_SPY=-1001234567890
 *
 * The TELEGRAM_INVITE_<TICKER> secrets are gone from the code. A static
 * link forwards forever, works for whoever holds it, and cannot be tied
 * to a member, so the bot mints a single-use link per member per channel
 * at connect time instead. When it cannot, that failure gets logged
 * loudly rather than papered over with a shared link.
 */

import { CHANNEL_TICKERS } from "./tickers.ts";

export function getBotToken(): string {
  const token = Deno.env.get("TELEGRAM_SUPPORT_BOT_TOKEN");
  if (!token) {
    throw new Error("Missing required env TELEGRAM_SUPPORT_BOT_TOKEN");
  }
  return token;
}

/** Map of ticker -> numeric channel chat id (empty string if unset). */
export function getChannelChatIds(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const ticker of CHANNEL_TICKERS) {
    out[ticker] = String(Deno.env.get(`TELEGRAM_CHAT_ID_${ticker}`) ?? "").trim();
  }
  return out;
}

interface TgResult<T = unknown> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

/** Low-level Telegram Bot API call. Never throws on a Telegram-level error;
 *  returns the parsed envelope so callers can decide how to react. */
export async function tgApi<T = unknown>(
  method: string,
  body: Record<string, unknown>,
): Promise<TgResult<T>> {
  const token = getBotToken();
  // TELEGRAM_API_BASE exists for the integration tests, which point the
  // real function at a local mock. It is never set in production.
  const base = String(Deno.env.get("TELEGRAM_API_BASE") ?? "https://api.telegram.org").replace(/\/$/, "");
  const response = await fetch(`${base}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  let payload: TgResult<T>;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, description: `Non-JSON response (${response.status})` };
  }
  return payload;
}

/**
 * Remove a user from a channel. We ban then immediately unban so the member
 * is kicked out but NOT permanently blocked — if they resubscribe later they
 * can rejoin with a fresh invite. Returns true if the user is no longer a
 * member afterward (including the case where they were already gone).
 */
export async function kickFromChannel(
  chatId: string,
  telegramUserId: number,
): Promise<{ ok: boolean; description?: string }> {
  if (!chatId) {
    return { ok: false, description: "missing chat id" };
  }

  const ban = await tgApi("banChatMember", {
    chat_id: chatId,
    user_id: telegramUserId,
    revoke_messages: false,
  });

  // "user not found" / "participant not found" means already removed — treat as success.
  if (!ban.ok) {
    const desc = String(ban.description || "").toLowerCase();
    const alreadyGone = desc.includes("not found") ||
      desc.includes("user_not_participant") ||
      desc.includes("member not found");
    if (!alreadyGone) {
      return { ok: false, description: ban.description };
    }
  }

  // Lift the ban so the seat is reusable on resubscribe.
  await tgApi("unbanChatMember", {
    chat_id: chatId,
    user_id: telegramUserId,
    only_if_banned: true,
  });

  return { ok: true };
}

export async function approveJoinRequest(chatId: string, telegramUserId: number) {
  return tgApi("approveChatJoinRequest", { chat_id: chatId, user_id: telegramUserId });
}

export async function declineJoinRequest(chatId: string, telegramUserId: number) {
  return tgApi("declineChatJoinRequest", { chat_id: chatId, user_id: telegramUserId });
}

export async function sendMessage(
  chatId: number | string,
  text: string,
  replyMarkup?: InlineKeyboard,
) {
  return tgApi<{ message_id?: number }>("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

/** How long a minted invite stays good. Long enough to tap through a
 *  signup that got interrupted, short enough that a leaked link dies on
 *  its own. Reconnecting from the dashboard mints a fresh one. */
export const INVITE_TTL_SECONDS = 24 * 60 * 60;

export interface InviteFailure {
  ticker: string;
  description: string;
}

/**
 * Mint one invite link for one member in one channel: member_limit 1, so
 * the first join spends it, and an expiry, so an unused link does not sit
 * live in a chat history forever. The name is what the channel's invite
 * list shows an admin later, so it says which channel and when, never who.
 */
export async function mintInviteLink(
  chatId: string,
  ticker: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<{ ok: boolean; url?: string; description?: string }> {
  if (!chatId) return { ok: false, description: `missing TELEGRAM_CHAT_ID_${ticker}` };
  const result = await tgApi<{ invite_link?: string }>("createChatInviteLink", {
    chat_id: chatId,
    name: `BCS ${ticker} ${new Date(nowSeconds * 1000).toISOString().slice(0, 10)}`,
    expire_date: nowSeconds + INVITE_TTL_SECONDS,
    member_limit: 1,
  });
  const url = String(result.result?.invite_link ?? "").trim();
  if (!result.ok || !url) {
    return { ok: false, description: result.description ?? "createChatInviteLink returned no link" };
  }
  return { ok: true, url };
}

/** Mint invites for exactly these tickers. Failures come back named, not
 *  swallowed: the caller logs them and tells the member which channels
 *  are missing, instead of handing over a shorter list in silence. */
export async function mintInvites(
  tickers: string[],
  chatIds: Record<string, string> = getChannelChatIds(),
): Promise<{ links: Array<{ ticker: string; url: string }>; failures: InviteFailure[] }> {
  const links: Array<{ ticker: string; url: string }> = [];
  const failures: InviteFailure[] = [];
  for (const ticker of tickers) {
    const minted = await mintInviteLink(chatIds[ticker] ?? "", ticker);
    if (minted.ok && minted.url) links.push({ ticker, url: minted.url });
    else {
      const description = minted.description ?? "unknown Telegram error";
      console.error(`telegram invite FAILED ticker=${ticker}: ${description}`);
      failures.push({ ticker, description });
    }
  }
  return { links, failures };
}

/** Which ticker a numeric chat id belongs to, or "". Join requests arrive
 *  carrying only the chat, and approving one without this mapping is how
 *  a Vigil member used to be waved into any channel that asked. */
export function tickerForChatId(
  chatId: string | number,
  chatIds: Record<string, string> = getChannelChatIds(),
): string {
  const wanted = String(chatId ?? "").trim();
  if (!wanted) return "";
  for (const [ticker, id] of Object.entries(chatIds)) {
    if (id && id === wanted) return ticker;
  }
  return "";
}

export interface KickResult {
  ticker: string;
  ok: boolean;
  description?: string;
}

/**
 * Remove a member from exactly the channels they were granted, reporting
 * every channel through onResult so the caller can write the audit row.
 * A missing chat id is a failure with a name on it. The old loop skipped
 * unset channels silently, which meant an unset channel was one nobody
 * could be removed from and nothing anywhere said so.
 */
export async function kickFromGrantedChannels(
  tickers: string[],
  telegramUserId: number,
  onResult: (result: KickResult) => Promise<void> | void = () => {},
  chatIds: Record<string, string> = getChannelChatIds(),
): Promise<{ kicked: number; failures: InviteFailure[] }> {
  let kicked = 0;
  const failures: InviteFailure[] = [];
  for (const ticker of tickers) {
    const chatId = chatIds[ticker] ?? "";
    const result: KickResult = chatId
      ? { ticker, ...(await kickFromChannel(chatId, telegramUserId)) }
      : { ticker, ok: false, description: `missing TELEGRAM_CHAT_ID_${ticker}` };
    if (result.ok) kicked += 1;
    else {
      const description = result.description ?? "unknown Telegram error";
      console.error(`telegram kick FAILED ticker=${ticker} user=${telegramUserId}: ${description}`);
      failures.push({ ticker, description });
    }
    await onResult(result);
  }
  return { kicked, failures };
}

/**
 * Inline keyboards and message editing, for the bot's channel walkthrough.
 * Eleven invite links dumped in one message was the old connect flow, and
 * nobody taps through eleven links with no sense of where they are. The bot
 * now keeps one message and edits it as the member moves channel to
 * channel, so the buttons under their thumb are always the next step.
 */

export interface InlineButton {
  text: string;
  url?: string;
  callback_data?: string;
}

export interface InlineKeyboard {
  inline_keyboard: InlineButton[][];
}

/** Rewrite a message the bot already sent, buttons included. Telegram
 *  refuses an edit that changes nothing, and a message older than 48 hours
 *  can't be edited at all, so callers check ok and fall back to a fresh
 *  message rather than leaving the member staring at a dead button. */
export async function editMessageText(
  chatId: number | string,
  messageId: number,
  text: string,
  replyMarkup?: InlineKeyboard,
) {
  return tgApi("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    // An empty keyboard clears the old buttons. Leaving reply_markup out
    // entirely keeps them, which is how a finished walkthrough would still
    // offer "I've joined" for a channel the member is already in.
    reply_markup: replyMarkup ?? { inline_keyboard: [] },
  });
}

/** Stop the spinner on a tapped button, with an optional short toast. */
export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string,
  showAlert = false,
) {
  return tgApi("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text, show_alert: showAlert } : {}),
  });
}

/**
 * Whether this Telegram account is really in this channel right now.
 *
 * This is the check that makes "I've joined" mean something. The invite
 * links carry member_limit 1, and Telegram won't let a link do that and
 * also create a join request, so no join event ever reaches the webhook.
 * Asking Telegram directly works because the bot is an admin in every
 * channel, and it verifies the actual seat instead of trusting the tap.
 *
 * A non-member isn't one answer: Telegram says "left" for someone it knows
 * about and errors with "user not found" for someone it doesn't. Both read
 * as not in, and so does any other failure, because guessing yes would
 * check off a channel the member never got into.
 */
export async function getChatMember(
  chatId: string,
  telegramUserId: number,
): Promise<{ ok: boolean; status?: string; inChannel: boolean; description?: string }> {
  if (!chatId) return { ok: false, inChannel: false, description: "missing chat id" };
  const result = await tgApi<{ status?: string }>("getChatMember", {
    chat_id: chatId,
    user_id: telegramUserId,
  });
  const status = String(result.result?.status ?? "").trim().toLowerCase();
  return {
    ok: result.ok,
    status: status || undefined,
    inChannel: result.ok && ["member", "administrator", "creator"].includes(status),
    description: result.description,
  };
}
