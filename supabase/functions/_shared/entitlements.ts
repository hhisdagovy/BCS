import { CHANNEL_TICKERS, normalizeChannelTicker, SIGNUM_TICKERS } from "./tickers.ts";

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
 *  stored when they chose it, Signum gets today's six, and a plan code does
 *  not know (Oculus is not sold through checkout yet) falls through to the
 *  stored row instead of inventing a roster here. */
export function entitledTickers(entitlement: Record<string, unknown> | null): string[] {
  if (!entitlement) return [];
  if (isEntitlementBlocked(entitlement.entitlement_status)) return [];

  // The plan decides the bundle, not the stored row, so a row written
  // before the MSFT swap cannot keep granting NVDA.
  if (planOf(entitlement) === "bundle") return [...SIGNUM_TICKERS];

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
    if (planOf(entitlement) === "bundle") {
      for (const ticker of SIGNUM_TICKERS) granted.add(ticker);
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
