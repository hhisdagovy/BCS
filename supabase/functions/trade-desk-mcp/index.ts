import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { createTradeDeskMcp, type Store } from "../_shared/trade-desk-mcp.ts";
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
    if (!row || row.plan !== "bundle" || row.entitlement_status !== "active") return [];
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
    const { error } = await admin.from(table).upsert(grant, { onConflict: "user_id" });
    if (error) throw error;
  },
  async revoke(userId, at) {
    const { error } = await admin.from(table).update({ revoked_at: at }).eq("user_id", userId).is("revoked_at", null);
    if (error) throw error;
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
Deno.serve(createTradeDeskMcp({
  store,
  enabled: env("BCS_MCP_ENABLED") === "true",
  pilots: split(env("BCS_MCP_PILOT_USER_IDS")),
  origins: split(env("BCS_MCP_UI_ORIGINS") || "https://bcs.ad,https://www.bcs.ad"),
}));
