/**
 * Removing one member from Telegram channels, with the audit row for
 * every channel. stripe-lifecycle and admin-delete-member each grew
 * their own copy of this sequence; the trial needs it in three more
 * places (expiry, conversion, the Vigil pick), so it lives here now.
 * The older two copies still work and can move over when somebody is
 * in those files anyway.
 */

import { grantedTickers } from "./entitlements.ts";
import { kickFromGrantedChannels, sendMessage } from "./telegram.ts";

// deno-lint-ignore no-explicit-any
type Supa = any;

export interface MemberKickResult {
  kicked: string[];
  failures: Array<{ ticker: string; description: string }>;
  skipped?: string;
}

export async function loadTelegramLink(
  supabase: Supa,
  userId: string | null,
  email: string | null,
) {
  if (!userId && !email) return null;
  let query = supabase.from("bcs_telegram_links").select("*").limit(1);
  query = userId ? query.eq("user_id", userId) : query.eq("email", email);
  const { data } = await query;
  return Array.isArray(data) ? data[0] ?? null : null;
}

/** Kick exactly these tickers. A member who never linked Telegram has
 *  no user id to ban, which comes back as a named skip rather than a
 *  quiet zero, because a channel they joined some other way can only
 *  be cleaned up by hand. */
export async function kickMemberChannels(
  supabase: Supa,
  params: {
    userId: string | null;
    email?: string | null;
    tickers: string[];
    reason: string;
  },
): Promise<MemberKickResult> {
  const tickers = [...new Set(params.tickers.filter(Boolean))];
  if (!tickers.length) return { kicked: [], failures: [] };
  const link = await loadTelegramLink(supabase, params.userId, params.email ?? null);
  if (!link?.telegram_user_id) {
    console.error(
      `telegram kick SKIPPED reason=${params.reason}: member has no linked telegram_user_id`,
    );
    return { kicked: [], failures: [], skipped: "no telegram link" };
  }
  const kicked: string[] = [];
  const { failures } = await kickFromGrantedChannels(
    tickers,
    Number(link.telegram_user_id),
    async (result) => {
      if (result.ok) kicked.push(result.ticker);
      await supabase.from("bcs_telegram_actions").insert({
        user_id: params.userId,
        telegram_user_id: link.telegram_user_id,
        ticker: result.ticker,
        action: "kick",
        status: result.ok ? "ok" : "error",
        reason: params.reason,
        detail: result.ok ? {} : { description: result.description ?? null },
      });
    },
  );
  return { kicked, failures };
}

/** Kick everything the entitlement and the channel-access row remember
 *  granting. Snapshot before you call this when a row is about to change
 *  shape: after a Vigil overwrite, nothing in the database still knows
 *  the trial carried eleven. */
export async function kickGrantedMemberChannels(
  supabase: Supa,
  params: {
    userId: string | null;
    email?: string | null;
    // deno-lint-ignore no-explicit-any
    entitlement: Record<string, any> | null;
    reason: string;
  },
): Promise<MemberKickResult> {
  const { data: channelAccess } = params.userId
    ? await supabase.from("bcs_channel_access").select("telegram_channels")
      .eq("user_id", params.userId).maybeSingle()
    : { data: null };
  const tickers = grantedTickers(params.entitlement, channelAccess?.telegram_channels);
  return kickMemberChannels(supabase, { ...params, tickers });
}

/** Best-effort Telegram note. Email is the record; this is the version
 *  they see in the app where the channels just changed. A blocked bot
 *  must never fail an expiry or a purchase. */
export async function notifyMemberOnTelegram(
  supabase: Supa,
  userId: string | null,
  email: string | null,
  text: string,
): Promise<boolean> {
  try {
    const link = await loadTelegramLink(supabase, userId, email);
    if (!link?.telegram_user_id) return false;
    const result = await sendMessage(Number(link.telegram_user_id), text);
    return Boolean(result?.ok);
  } catch (error) {
    console.error("telegram notify failed", error instanceof Error ? error.message : error);
    return false;
  }
}
