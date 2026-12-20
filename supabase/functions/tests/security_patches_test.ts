/**
 * The December 19th, 2026 audit holes, re-tested the way they were proven.
 *
 * A forged token claiming service_role used to make briefing-desk-send go
 * looking for mail to send, and a Vigil member could rotate tickers and
 * collect every channel. Both real functions run here against a mock
 * PostgREST, mock Auth, and a mock Bot API, so no briefing sends, no
 * charge happens, and nobody's account gets touched.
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
const USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "member@example.com",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
};

class MockSupabase {
  requests: Array<{ method: string; path: string; body: any }> = [];
  singleRows: Record<string, Record<string, unknown> | null> = {};
  /** Bearer tokens Auth accepts. Anything else is a forged or dead session. */
  validTokens = new Set(["staff-token", "member-token"]);
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, (req) => this.handle(req));
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.requests = []; this.singleRows = {}; }
  private async handle(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname;
    const text = await req.text();
    let body: any = null;
    if (text) { try { body = JSON.parse(text); } catch { body = text; } }

    if (path.startsWith("/auth/v1/")) {
      if (path === "/auth/v1/user") {
        const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!this.validTokens.has(token)) {
          return Response.json(
            { code: 401, error_code: "bad_jwt", msg: "invalid JWT: signature is invalid" },
            { status: 401 },
          );
        }
        return Response.json(USER);
      }
      // Admin get/update by id.
      return Response.json(USER);
    }

    const table = path.replace("/rest/v1/", "");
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
  writes(table: string) {
    return this.requests.filter((r) => r.method !== "GET" && r.path === table);
  }
  reads(table: string) {
    return this.requests.filter((r) => r.method === "GET" && r.path === table);
  }
  async close() { await this.server.shutdown(); }
}

class MockTelegram {
  calls: Array<{ method: string; body: any }> = [];
  forbidden = new Set<string>();
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
      const method = new URL(req.url).pathname.split("/").pop() ?? "";
      const body = await req.json().catch(() => ({}));
      this.calls.push({ method, body });
      if (this.forbidden.has(String(body.chat_id))) {
        return Response.json({ ok: false, error_code: 400, description: "Bad Request: not enough rights" });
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
  SUPABASE_ANON_KEY: "test-anon-key",
  RESEND_API_KEY: "test-resend-key",
  TELEGRAM_SUPPORT_BOT_TOKEN: "test-bot-token",
  TELEGRAM_API_BASE: `http://127.0.0.1:${tg.port}`,
  ...Object.fromEntries(Object.entries(CHAT_IDS).map(([t, id]) => [`TELEGRAM_CHAT_ID_${t}`, id])),
});

const post = async (token: string, body: unknown) => {
  const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
};

/** Exactly the attack from the audit: a hand-made, unsigned token whose
 *  payload claims service_role. */
const forgedServiceRoleToken = () => {
  const b64 = (o: unknown) =>
    btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({ role: "service_role", iss: "supabase" })}.`;
};

Deno.test("briefing-desk-send does not trust a forged token", async (t) => {
  const supa = new MockSupabase();
  const tg = new MockTelegram();
  const child = await startFunction("briefing-desk-send", baseEnv(supa, tg));
  try {
    await t.step("forged service_role claim gets 401 and the function never looks for mail", async () => {
      supa.reset();
      const res = await post(forgedServiceRoleToken(), { slug: "no-such-briefing", force: true });
      assertEquals(res.status, 401);
      assertEquals(supa.reads("briefing_desk").length, 0);
      assertEquals(supa.reads("briefing_desk_subscribers").length, 0);
    });

    await t.step("the real service key still reaches the lookup", async () => {
      supa.reset();
      const res = await post("test-service-key", { slug: "no-such-briefing" });
      assertEquals(res.status, 404);
    });

    await t.step("a near-miss service key is not the service key", async () => {
      supa.reset();
      const res = await post("test-service-kez", { slug: "no-such-briefing" });
      assertEquals(res.status, 401);
      assertEquals(supa.reads("briefing_desk").length, 0);
    });

    await t.step("active staff can send, deactivated staff cannot", async () => {
      supa.reset();
      supa.singleRows["profiles"] = { role: "admin", active: true };
      assertEquals((await post("staff-token", { slug: "no-such-briefing" })).status, 404);

      supa.reset();
      supa.singleRows["profiles"] = { role: "admin", active: false };
      supa.singleRows["bcs_site_staff"] = { user_id: "11111111-1111-4111-8111-111111111111" };
      const res = await post("staff-token", { slug: "no-such-briefing" });
      assertEquals(res.status, 403);
      assertEquals(supa.reads("briefing_desk").length, 0);
    });

    await t.step("site staff with no CRM profile still passes", async () => {
      supa.reset();
      supa.singleRows["bcs_site_staff"] = { user_id: "11111111-1111-4111-8111-111111111111" };
      assertEquals((await post("staff-token", { slug: "no-such-briefing" })).status, 404);
    });
  } finally {
    child.kill();
    await supa.close();
    await tg.close();
  }
});

Deno.test("a Vigil seat picks once", async (t) => {
  const supa = new MockSupabase();
  const tg = new MockTelegram();
  const child = await startFunction("member-onboarding", baseEnv(supa, tg));
  const setup = (selectedTicker: string) => post("member-token", {
    action: "complete_setup",
    profile: { firstName: "Test", lastName: "Member" },
    selectedTicker,
  });
  const entitlement = (over: Record<string, unknown>) => {
    supa.singleRows["bcs_entitlements"] = {
      id: "e1", user_id: "11111111-1111-4111-8111-111111111111", plan: "single", plan_key: "single",
      entitlement_status: "active", allowed_ticker: "SPY", allowed_tickers: ["SPY"], ...over,
    };
  };
  try {
    await t.step("rotation is refused and nothing gets written", async () => {
      supa.reset(); tg.reset(); entitlement({});
      supa.singleRows["bcs_telegram_links"] = { telegram_user_id: 4242 };
      const res = await setup("TSLA");
      assertEquals(res.status, 400);
      assertStringIncludes(String(res.json.error), "support@bcs.ad");
      assertEquals(supa.writes("bcs_entitlements").length, 0);
      assertEquals(supa.writes("bcs_channel_access").length, 0);
      assertEquals(tg.calls.length, 0);
    });

    await t.step("re-submitting the same engine is a quiet no-op", async () => {
      supa.reset(); tg.reset(); entitlement({});
      assertEquals((await setup("SPY")).status, 200);
      assertEquals(supa.writes("bcs_entitlements").length, 0);
    });

    await t.step("a first pick from pending sticks, with nobody to kick", async () => {
      supa.reset(); tg.reset();
      entitlement({ entitlement_status: "pending_channel_selection", allowed_ticker: null, allowed_tickers: [] });
      assertEquals((await setup("TSLA")).status, 200);
      assertEquals(supa.writes("bcs_entitlements")[0].body.allowed_ticker, "TSLA");
      assertEquals(tg.calls.length, 0);
    });

    await t.step("a staff reset kicks the old channel before the new engine sticks", async () => {
      supa.reset(); tg.reset();
      entitlement({ entitlement_status: "pending_channel_selection" });
      supa.singleRows["bcs_telegram_links"] = { telegram_user_id: 4242 };
      assertEquals((await setup("TSLA")).status, 200);
      const bans = tg.of("banChatMember");
      assertEquals(bans.length, 1);
      assertEquals(bans[0].body.chat_id, CHAT_IDS.SPY);
      assertEquals(bans[0].body.user_id, 4242);
      assertEquals(supa.writes("bcs_entitlements")[0].body.allowed_ticker, "TSLA");
      assertEquals(supa.writes("bcs_telegram_actions")[0].body.reason, "vigil_channel_change");
    });

    await t.step("a kick that fails aborts the switch instead of granting two channels", async () => {
      supa.reset(); tg.reset();
      entitlement({ entitlement_status: "pending_channel_selection" });
      supa.singleRows["bcs_telegram_links"] = { telegram_user_id: 4242 };
      tg.forbidden.add(CHAT_IDS.SPY);
      const res = await setup("TSLA");
      assertEquals(res.status, 400);
      assertEquals(supa.writes("bcs_entitlements").length, 0);
      assertEquals(supa.writes("bcs_channel_access").length, 0);
    });
  } finally {
    child.kill();
    await supa.close();
    await tg.close();
  }
});
