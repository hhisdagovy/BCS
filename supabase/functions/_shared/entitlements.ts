import { SUPPORTED_TICKERS } from "./telegram.ts";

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
  if (plan === "bundle") return [...SUPPORTED_TICKERS];

  const tickers = Array.isArray(entitlement.allowed_tickers) ? entitlement.allowed_tickers : [];
  return tickers
    .map((t) => String(t).trim().toUpperCase())
    .filter((t) => (SUPPORTED_TICKERS as readonly string[]).includes(t));
}