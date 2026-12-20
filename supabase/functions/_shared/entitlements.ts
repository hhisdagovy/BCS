import { CHANNEL_TICKERS, LIVE_TICKERS, normalizeChannelTicker, SIGNUM_TICKERS } from "./tickers.ts";
import { trialExpired } from "./trial.ts";

export const ENTITLEMENT_BLOCKED_STATUSES = [
  "revoked",
  "inactive",
  "provisioning_failed",
] as const;

/** True when onboarding actions or channel access must be denied. */
export function isEntitlementBlocked(status: unknown): boolean {
  const normalized = String(status ?? "").trim().toLowerCase();
  return (ENTITLEMENT_BLOCKED_STATUSES as readonly string[]).includes(normalized);
}

function planOf(entitlement: Record<string, unknown>): string {
  return String(entitlement.plan ?? entitlement.plan_key ?? "").trim().toLowerCase();
}

function storedTickers(entitlement: Record<string, unknown>, unionSingle = false): string[] {
  const tickers = Array.isArray(entitlement.allowed_tickers) ? entitlement.allowed_tickers : [];
  const listed = tickers.map((t) => normalizeChannelTicker(t)).filter(Boolean);
  const single = normalizeChannelTicker(entitlement.allowed_ticker);
  // For access, the list wins when it exists: a stale allowed_ticker beside
  // a newer list must not turn one Vigil channel into two. The kick loop
  // passes unionSingle, because there remembering both is the safe side.
  if (listed.length && !unionSingle) return listed;
  return [...listed, ...(single ? [single] : [])];
}

/** Tickers a member may access via Telegram, or [] when revoked / inactive.
 *  This is the purchase, read at invite time: Vigil gets the one live ticker
 *  stored when they chose it, Signum gets today's six, and Oculus gets
 *  the eleven live engines. Admin grants and checkout both write plan
 *  "full" for Oculus, and the roster reads LIVE_TICKERS so a demoted
 *  engine leaves Oculus the
 *  same day it leaves the fleet. */
export function entitledTickers(
  entitlement: Record<string, unknown> | null,
  now: Date = new Date(),
): string[] {
  if (!entitlement) return [];
  if (isEntitlementBlocked(entitlement.entitlement_status)) return [];
  // A trial is plan "full" with an end date, and the date decides here,
  // not the expiry cron. A dead scheduler delays the Telegram kick; it
  // never lets the bot mint fresh invites for a trial that already ended.
  if (trialExpired(entitlement, now)) return [];

  // The plan decides the bundle, not the stored row, so a row written
  // before the MSFT swap cannot keep granting NVDA.
  const plan = planOf(entitlement);
  if (plan === "bundle") return [...SIGNUM_TICKERS];
  if (plan === "full" || plan === "oculus") return [...LIVE_TICKERS];

  // Stored rows keep legacy channels. New selections are gated to the
  // live fleet where they are made, not here.
  return [...new Set(storedTickers(entitlement))];
}

/**
 * Every channel this member was ever granted, for the kick loop. Wider than
 * entitledTickers on purpose and blind to status, because revocation runs
 * after the row flips to revoked: a Signum member who joined NVDA before the
 * swap still has to come out of NVDA, and a channel-access row can remember
 * a grant the entitlement row no longer carries. It is not the whole fleet,
 * though. Kicking a Vigil member out of eleven channels they never bought
 * would also ban-and-unban them in channels where they may hold a seat some
 * other way, and it buried real failures in eleven rows of noise.
 */
export function grantedTickers(
  entitlement: Record<string, unknown> | null,
  channelAccessTickers: unknown = [],
): string[] {
  if (!entitlement && !Array.isArray(channelAccessTickers)) return [];
  const granted = new Set<string>();
  if (entitlement) {
    const plan = planOf(entitlement);
    if (plan === "bundle") {
      for (const ticker of SIGNUM_TICKERS) granted.add(ticker);
    } else if (plan === "full" || plan === "oculus") {
      for (const ticker of LIVE_TICKERS) granted.add(ticker);
    }
    for (const ticker of storedTickers(entitlement, true)) granted.add(ticker);
  }
  if (Array.isArray(channelAccessTickers)) {
    for (const value of channelAccessTickers) {
      const ticker = normalizeChannelTicker(value);
      if (ticker) granted.add(ticker);
    }
  }
  // Fleet order, so logs and tests read the same way every time.
  return CHANNEL_TICKERS.filter((ticker) => granted.has(ticker));
}

export type VigilSelection =
  | { action: "allow"; previousTickers: string[] }
  | { action: "noop"; previousTickers: string[] }
  | { action: "reject"; previousTickers: string[] };

/**
 * Whether a Vigil member may pick this engine themselves.
 *
 * A seat buys one channel, so the member picks once. Before December
 * 19th, 2026 complete_setup accepted a new ticker on every call and
 * nothing kicked the channel they left, which meant eleven rotations
 * collected the whole fleet for a single-channel price.
 *
 * Allow only a first pick: the pending state checkout leaves behind, or
 * a legacy row that never got a ticker. Staff can reopen the pick by
 * setting the member back to pending_channel_selection in admin, and
 * then previousTickers names what the caller must kick before the new
 * engine sticks. Asking for the engine they already hold is a no-op,
 * because the setup form can legitimately submit twice.
 */
export function vigilSelectionDecision(
  entitlement: Record<string, unknown> | null,
  requestedTicker: string,
): VigilSelection {
  const previousTickers = entitlement
    ? [...new Set(storedTickers(entitlement, true))]
    : [];
  const status = String(entitlement?.entitlement_status ?? "").trim().toLowerCase();
  // Pending never no-ops, even on the same engine: the pick is what flips
  // the row back to active.
  if (status !== "pending_channel_selection" && previousTickers.length === 1 && previousTickers[0] === requestedTicker) {
    return { action: "noop", previousTickers };
  }
  if (status === "pending_channel_selection" || previousTickers.length === 0) {
    return { action: "allow", previousTickers };
  }
  return { action: "reject", previousTickers };
}
