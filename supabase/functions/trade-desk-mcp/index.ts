import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { active, createTradeDeskMcp, type Store } from "../_shared/trade-desk-mcp.ts";
import { alertTarget, canDeliverAlert, dispatchAuthorized, sendSignalAlert, type Alert } from "../_shared/trade-desk-alerts.ts";
import { entitledTickers } from "../_shared/entitlements.ts";

const env = (key: string) => Deno.env.get(key)?.trim() || "";
const url = env("SUPABASE_URL");
const auth = { autoRefreshToken: false, persistSession: false };
const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), { auth });
const sessions = createClient(url, env("SUPABASE_ANON_KEY"), { auth });
const table = "bcs_mcp_member_keys";
const split = (names: string) => new Set(names.split(",").map((x) => x.trim()).filter(Boolean));
const store: Store = {
  async memberId(jwt) {
    const { data, error } = await sessions.auth.getUser(jwt);
    return error ? null : data.user?.id ?? null;
  },
  async tickers(userId) {
    const [account, entitlement] = await Promise.all([
      admin.auth.admin.getUserById(userId),
      admin.from("bcs_entitlements").select("plan,entitlement_status,allowed_tickers").eq("user_id", userId).maybeSingle(),
    ]);
    const user = account.data?.user;
    const ban = (user as (typeof user & { banned_until?: string }))?.banned_until;
    if (account.error || !user || user.user_metadata?.is_demo === true || ban &&
      Date.parse(ban) > Date.now()) return [];
    if (entitlement.error) throw entitlement.error;
    const row = entitlement.data;
    if (!row || !["bundle", "full", "oculus"].includes(row.plan) || row.entitlement_status !== "active") return [];
    const setup = user.user_metadata?.setup_completed;
    if (setup !== true && setup !== "true") return [];
    const available = entitledTickers(row);
    // A narrower grant must never expand to the normal bundle defaults.
    if (Array.isArray(row.allowed_tickers)) {
      const explicit = new Set(row.allowed_tickers.map((ticker: unknown) => String(ticker).toUpperCase()));
      return available.filter((ticker) => explicit.has(ticker));
    }
    return available;
  },
  async grantByHash(hash) {
    const { data, error } = await admin.from(table).select("*").eq("token_hash", hash).maybeSingle();
    if (error) throw error;
    return data;
  },
  async grantByUser(userId) {
    const { data, error } = await admin.from(table).select("*").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    return data;
  },
  async save(grant) {
    const { error } = await admin.from(table).upsert({ ...grant, alerts_opted_in_at: null }, { onConflict: "user_id" });
    if (error) throw error;
  },
  async revoke(userId, at) {
    const { error } = await admin.from(table).update({ revoked_at: at, alerts_opted_in_at: null }).eq("user_id", userId).is("revoked_at", null);
    if (error) throw error;
  },
  async setAlerts(grant, enabledAt) {
    const { data, error } = await admin.from(table).update({ alerts_opted_in_at: enabledAt })
      .eq("user_id", grant.user_id).eq("token_hash", grant.token_hash)
      .is("revoked_at", null).select("user_id").maybeSingle();
    if (error || (!data && enabledAt)) throw error ?? new Error("Grant changed");
  },
  async read(tickers, { id, limit }) {
    let query = admin.from("bcs_signals")
      .select("id,stock,contract_type,strike,expiration,timestamp,status,price,play_entry,play_tp1,play_tp2,play_tp3,play_stop,entry_premium_real")
      .in("stock", tickers).order("timestamp", { ascending: false }).limit(limit);
    if (id) query = query.eq("id", id);
    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  },
};
const enabled = env("BCS_MCP_ENABLED") === "true";
const pilots = split(env("BCS_MCP_PILOT_USER_IDS"));
const rawTarget = alertTarget(env("BCS_ALERT_USER_ID"), env("BCS_ALERT_WEBHOOK_URL"),
  env("BCS_ALERT_SIGNING_SECRET"), env("BCS_ALERT_DISPATCH_TOKEN"));
const target = enabled && rawTarget && pilots.has(rawTarget.userId) ? rawTarget : null;
const mcp = createTradeDeskMcp({
  store, enabled, pilots, alertUserId: target?.userId,
  origins: split(env("BCS_MCP_UI_ORIGINS") || "https://bcs.ad,https://www.bcs.ad,https://dashboard.bcs.ad"),
});

Deno.serve(async (req) => {
  if (!/\/trade-desk-mcp\/dispatch\/?$/.test(new URL(req.url).pathname)) return mcp(req);
  const headers = { "Cache-Control": "no-store" };
  if (!target || req.method !== "POST" || req.headers.has("origin") ||
      !dispatchAuthorized(req.headers.get("authorization"), target.dispatchToken)) {
    return new Response(null, { status: 404, headers });
  }

  const outbox = "bcs_mcp_signal_alerts";
  try {
    const { error: cleanupError } = await admin.from(outbox)
      .delete().lt("created_at", new Date(Date.now() - 86400000).toISOString());
    if (cleanupError) throw cleanupError;
    const { data, error } = await admin.rpc("bcs_claim_mcp_signal_alerts", { p_user_id: target.userId });
    if (error) throw error;
    const counts = { sent: 0, skipped: 0, retry: 0 };
    for (const event of (data ?? []) as Alert[]) {
      const tickers = await store.tickers(target.userId);
      const grant = await store.grantByUser(target.userId);
      const now = Date.now();
      const eligible = active(grant, now) && canDeliverAlert(event, grant?.alerts_opted_in_at ?? null, tickers, now);
      if (eligible && !await sendSignalAlert(target, event)) { counts.retry++; continue; }
      const { error: finishError } = await admin.from(outbox)
        .update({ finished_at: new Date().toISOString() }).eq("event_id", event.event_id).eq("attempts", event.attempts);
      if (finishError) throw finishError;
      if (eligible) counts.sent++;
      else counts.skipped++;
    }
    return Response.json(counts, { headers });
  } catch {
    return Response.json({ error: "Dispatch unavailable." }, { status: 503, headers });
  }
});
