/**
 * Telegram Bot API helpers shared by the telegram-bot and stripe-lifecycle
 * functions. The bot must be an administrator (with "Ban users" permission)
 * in every channel for banChatMember to succeed.
 *
 * Required secrets:
 *   TELEGRAM_SUPPORT_BOT_TOKEN           the @BotFather token
 *   TELEGRAM_CHAT_ID_<TICKER>    numeric channel id per ticker, e.g.
 *                                TELEGRAM_CHAT_ID_SPY=-1001234567890
 *
 * Note: the chat id (-100...) is NOT the public invite link. To kick a user
 * you need the numeric id, which is why these are separate env vars from the
 * TELEGRAM_INVITE_<TICKER> links used elsewhere.
 */

export const SUPPORTED_TICKERS = ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"] as const;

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
  for (const ticker of SUPPORTED_TICKERS) {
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
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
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

export async function sendMessage(chatId: number | string, text: string) {
  return tgApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
}
