/**
 * Integration tests for Telegram access following the purchase.
 *
 * The real telegram-bot and stripe-lifecycle functions run as child
 * processes, with SUPABASE_URL pointed at a mock PostgREST and
 * TELEGRAM_API_BASE at a mock Bot API that records every call. Nothing
 * here touches a real channel, a real member, or api.telegram.org.
 *
 * Run: deno test --allow-net --allow-env --allow-run --allow-read supabase/functions/tests/
 */

import { assertEquals, assertStringIncludes } from "jsr:@std/assert";

const freePort = () => {
  const l = Deno.listen({ port: 0 });
  const p = (l.addr as Deno.NetAddr).port;
  l.close();
  return p;
};
const FUNC_PORT = freePort();
const CHAT_IDS: Record<string, string> = {
  SPY: "-1001", TSLA: "-1002", META: "-1003", AAPL: "-1004", AMZN: "-1005",
  CRM: "-1006", SPCX: "-1007", MSFT: "-1008", GOOGL: "-1009", TSM: "-1010",
  AMD: "-1011", NVDA: "-1012",
};
const TICKER_BY_CHAT = Object.fromEntries(Object.entries(CHAT_IDS).map(([t, id]) => [id, t]));

class MockSupabase {
  requests: Array<{ method: string; path: string; body: any }> = [];
  singleRows: Record<string, Record<string, unknown> | null> = {};
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, (req) => this.handle(req));
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.requests = []; this.singleRows = {}; }
  private async handle(req: Request): Promise<Response> {
    const table = new URL(req.url).pathname.replace("/rest/v1/", "");
    const text = await req.text();
    let body: any = null;
    if (text) { try { body = JSON.parse(text); } catch { body = text; } }
    this.requests.push({ method: req.method, path: table, body });
    if (req.method === "GET") {
      const row = this.singleRows[table] ?? null;
      if ((req.headers.get("accept") ?? "").includes("pgrst.object")) {
        return row ? Response.json(row) : Response.json(
          { code: "PGRST116", message: "no rows", details: null, hint: null }, { status: 406 });
      }
      return Response.json(row ? [row] : []);
    }
    if (req.method === "PATCH") return new Response(null, { status: 204 });
    if (req.method === "POST") return new Response(null, { status: 201 });
    return new Response(null, { status: 204 });
  }
  inserts(table: string) { return this.requests.filter((r) => r.method === "POST" && r.path === table).map((r) => r.body); }
  async close() { await this.server.shutdown(); }
}

class MockTelegram {
  calls: Array<{ method: string; body: any }> = [];
  /** Chat ids where the bot has no admin rights, the December 18th reality. */
  forbidden = new Set<string>();
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
      const method = new URL(req.url).pathname.split("/").pop() ?? "";
      const body = await req.json().catch(() => ({}));
      this.calls.push({ method, body });
      if (this.forbidden.has(String(body.chat_id)) && method !== "sendMessage") {
        return Response.json({ ok: false, error_code: 400, description: "Bad Request: not enough rights to manage chat invite link" });
      }
      if (method === "createChatInviteLink") {
        return Response.json({ ok: true, result: { invite_link: `https://t.me/+test-${TICKER_BY_CHAT[String(body.chat_id)]}-${this.calls.length}` } });
      }
      return Response.json({ ok: true, result: true });
    });
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.calls = []; this.forbidden = new Set(); }
  of(method: string) { return this.calls.filter((c) => c.method === method); }
  async close() { await this.server.shutdown(); }
}

async function startFunction(dir: string, env: Record<string, string>) {
  const here = new URL(".", import.meta.url);
  const child = new Deno.Command(Deno.execPath(), {
    args: ["run", "--node-modules-dir=none", "--allow-net", "--allow-env", "--allow-read",
      new URL("serve_shim.ts", here).pathname, new URL(`../${dir}/index.ts`, here).href],
    env: { ...env, TEST_FUNC_PORT: String(FUNC_PORT) },
    stdout: "null", stderr: "null",
  }).spawn();
  for (let i = 0; i < 150; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try {
      const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`, { method: "OPTIONS" });
      await res.body?.cancel();
      return child;
    } catch { /* not up yet */ }
  }
  child.kill();
  throw new Error(`${dir} did not start`);
}

const baseEnv = (supa: MockSupabase, tg: MockTelegram) => ({
  SUPABASE_URL: `http://127.0.0.1:${supa.port}`,
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  TELEGRAM_SUPPORT_BOT_TOKEN: "test-bot-token",
  TELEGRAM_API_BASE: `http://127.0.0.1:${tg.port}`,
  ...Object.fromEntries(Object.entries(CHAT_IDS).map(([t, id]) => [`TELEGRAM_CHAT_ID_${t}`, id])),
});

Deno.test("telegram-bot invites follow the purchase", async (t) => {
  const supa = new MockSupabase();
  const tg = new MockTelegram();
  const child = await startFunction("telegram-bot", { ...baseEnv(supa, tg), TELEGRAM_WEBHOOK_SECRET: "wh-test" });
  const post = async (update: unknown) => {
    const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "wh-test" },
      body: JSON.stringify(update),
    });
    assertEquals(res.status, 200);
    await res.body?.cancel();
  };
  const start = () => post({ message: { text: "/start tok123", from: { id: 4242, username: "member" } } });
  const linked = () => {
    supa.singleRows["bcs_telegram_links"] = { id: "l1", user_id: "user_1", email: "m@example.com", telegram_user_id: 4242, telegram_username: "member", linked_at: null };
  };

  try {
    await t.step("Vigil AMD gets one single-use AMD link and nothing else", async () => {
      supa.reset(); tg.reset(); linked();
      supa.singleRows["bcs_entitlements"] = { user_id: "user_1", plan: "single", entitlement_status: "active", allowed_tickers: ["AMD"], allowed_ticker: "AMD" };
      await start();
      const mints = tg.of("createChatInviteLink");
      assertEquals(mints.length, 1);
      assertEquals(mints[0].body.chat_id, CHAT_IDS.AMD);
      assertEquals(mints[0].body.member_limit, 1);
      assertEquals(mints[0].body.expire_date > Math.floor(Date.now() / 1000), true);
      assertEquals(mints[0].body.expire_date <= Math.floor(Date.now() / 1000) + 24 * 3600 + 5, true);
      const dm = tg.of("sendMessage")[0].body.text as string;
      assertStringIncludes(dm, "AMD signals");
      assertEquals(dm.includes("SPY"), false);
    });

    await t.step("Signum walks today's six one at a time, no stale NVDA", async () => {
      supa.reset(); tg.reset(); linked();
      supa.singleRows["bcs_entitlements"] = { user_id: "user_1", plan: "bundle", entitlement_status: "active", allowed_tickers: ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"] };
      await start();
      // The walkthrough mints one link at a time instead of dumping six.
      // The full six, MSFT in and NVDA out, is walked end to end in
      // telegram_trial_walkthrough_test.ts against a stateful mock.
      assertEquals(tg.of("createChatInviteLink").map((c) => TICKER_BY_CHAT[String(c.body.chat_id)]), ["SPY"]);
      const dm = tg.of("sendMessage")[0].body.text as string;
      assertStringIncludes(dm, "0 of 6 in");
      assertEquals(dm.includes("NVDA"), false);
    });

    await t.step("a channel the bot cannot invite into fails loudly, no static fallback", async () => {
      supa.reset(); tg.reset(); linked();
      tg.forbidden.add(CHAT_IDS.MSFT);
      supa.singleRows["bcs_entitlements"] = { user_id: "user_1", plan: "single", entitlement_status: "active", allowed_tickers: ["MSFT"] };
      await start();
      const dm = tg.of("sendMessage")[0].body.text as string;
      assertStringIncludes(dm, "couldn't create your MSFT link");
      assertEquals(dm.includes("+test-MSFT"), false);
      const errors = supa.inserts("bcs_telegram_actions").filter((a) => a.status === "error");
      assertEquals(errors.length, 1);
      assertEquals(errors[0].ticker, "MSFT");
      assertEquals(errors[0].action, "invite");
    });

    await t.step("join requests are judged per channel, not per member", async () => {
      supa.reset(); tg.reset(); linked();
      supa.singleRows["bcs_entitlements"] = { user_id: "user_1", plan: "single", entitlement_status: "active", allowed_tickers: ["SPY"] };
      await post({ chat_join_request: { from: { id: 4242, username: "member" }, chat: { id: Number(CHAT_IDS.TSLA) } } });
      assertEquals(tg.of("declineChatJoinRequest").length, 1);
      assertEquals(tg.of("approveChatJoinRequest").length, 0);
      await post({ chat_join_request: { from: { id: 4242, username: "member" }, chat: { id: Number(CHAT_IDS.SPY) } } });
      assertEquals(tg.of("approveChatJoinRequest").length, 1);
    });

    await t.step("a refused approval is logged as an error, not ok", async () => {
      supa.reset(); tg.reset(); linked();
      tg.forbidden.add(CHAT_IDS.SPY);
      supa.singleRows["bcs_entitlements"] = { user_id: "user_1", plan: "single", entitlement_status: "active", allowed_tickers: ["SPY"] };
      await post({ chat_join_request: { from: { id: 4242, username: "member" }, chat: { id: Number(CHAT_IDS.SPY) } } });
      assertEquals(supa.inserts("bcs_telegram_actions").map((a) => a.status), ["error"]);
    });
  } finally {
    child.kill(); await child.status; await supa.close(); await tg.close();
  }
});

async function stripeSignature(payload: string, secret: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`));
  const v1 = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=${v1}`;
}

Deno.test("stripe-lifecycle kicks exactly the granted channels", async (t) => {
  const supa = new MockSupabase();
  const tg = new MockTelegram();
  // AMD deliberately unconfigured in this child, to prove a missing chat id
  // is a named failure and not a silent skip.
  const env = baseEnv(supa, tg);
  delete (env as Record<string, string>)["TELEGRAM_CHAT_ID_AMD"];
  const child = await startFunction("stripe-lifecycle", {
    ...env, STRIPE_SECRET_KEY: "sk_test_dummy", STRIPE_LIFECYCLE_WEBHOOK_SECRET: "whsec_test",
  });
  const refund = async () => {
    const payload = JSON.stringify({ id: "evt_1", object: "event", api_version: "2024-06-20", type: "charge.refunded",
      data: { object: { id: "ch_1", amount: 199500, amount_refunded: 199500, customer: "cus_123", payment_intent: "pi_1" } } });
    const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`, { method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": await stripeSignature(payload, "whsec_test") }, body: payload });
    return { status: res.status, json: await res.json() };
  };

  try {
    await t.step("a refunded Signum member leaves the six plus legacy NVDA, no other channel", async () => {
      supa.reset(); tg.reset();
      supa.singleRows["bcs_entitlements"] = { id: "ent_1", user_id: "user_1", email: "m@example.com", plan: "bundle",
        entitlement_status: "active", allowed_tickers: ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"], stripe_customer_id: "cus_123" };
      supa.singleRows["bcs_telegram_links"] = { telegram_user_id: 4242, user_id: "user_1" };
      supa.singleRows["bcs_channel_access"] = { telegram_channels: ["SPY", "NVDA"] };
      const { status, json } = await refund();
      assertEquals(status, 200);
      assertEquals(json.telegram.kicked, 7);
      assertEquals(tg.of("banChatMember").map((c) => TICKER_BY_CHAT[String(c.body.chat_id)]),
        ["SPY", "TSLA", "META", "AAPL", "AMZN", "MSFT", "NVDA"]);
    });

    await t.step("a missing chat id is a named error row, never a skip", async () => {
      supa.reset(); tg.reset();
      supa.singleRows["bcs_entitlements"] = { id: "ent_1", user_id: "user_1", email: "m@example.com", plan: "single",
        entitlement_status: "active", allowed_tickers: ["AMD"], stripe_customer_id: "cus_123" };
      supa.singleRows["bcs_telegram_links"] = { telegram_user_id: 4242, user_id: "user_1" };
      const { json } = await refund();
      assertEquals(json.telegram.kicked, 0);
      assertEquals(json.telegram.failures, [{ ticker: "AMD", description: "missing TELEGRAM_CHAT_ID_AMD" }]);
      const rows = supa.inserts("bcs_telegram_actions");
      assertEquals(rows.map((r) => [r.ticker, r.status]), [["AMD", "error"]]);
    });

    await t.step("a redelivered event for an already-revoked member retries the kick", async () => {
      supa.reset(); tg.reset();
      supa.singleRows["bcs_entitlements"] = { id: "ent_1", user_id: "user_1", email: "m@example.com", plan: "single",
        entitlement_status: "revoked", allowed_tickers: ["SPY"], stripe_customer_id: "cus_123" };
      supa.singleRows["bcs_telegram_links"] = { telegram_user_id: 4242, user_id: "user_1" };
      const { json } = await refund();
      assertEquals(json.alreadyRevoked, true);
      assertEquals(tg.of("banChatMember").length, 1);
    });
  } finally {
    child.kill(); await child.status; await supa.close(); await tg.close();
  }
});
