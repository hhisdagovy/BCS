import { normalizeChannelTicker, SIGNUM_TICKERS } from "./tickers.ts";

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

/** Tickers a member may access via Telegram, or [] when revoked / inactive. */
export function entitledTickers(entitlement: Record<string, unknown> | null): string[] {
  if (!entitlement) return [];
  if (isEntitlementBlocked(entitlement.entitlement_status)) return [];

  const plan = String(entitlement.plan ?? "").trim().toLowerCase();
  // The plan decides the bundle, not the stored row, so a row written
  // before the MSFT swap cannot keep granting NVDA.
  if (plan === "bundle") return [...SIGNUM_TICKERS];

  const tickers = Array.isArray(entitlement.allowed_tickers) ? entitlement.allowed_tickers : [];
  // Stored rows keep legacy channels. New selections are gated to the
  // live fleet where they are made, not here.
  return tickers.map((t) => normalizeChannelTicker(t)).filter(Boolean);
}