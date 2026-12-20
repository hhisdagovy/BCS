/**
 * Integration tests for the bot's channel walkthrough and trial rules.
 *
 * The real telegram-bot function runs as a child process against a stateful
 * mock PostgREST (filters, updates, and the two unique constraints that
 * matter) and a mock Bot API that knows who is really in which channel.
 * That membership model is the point: "I've joined" only counts when
 * getChatMember agrees, so these tests join channels in the mock the way a
 * member would in Telegram. Nothing here touches a real channel, a real
 * member, or api.telegram.org.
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
const LIVE = ["SPY", "TSLA", "META", "AAPL", "AMZN", "CRM", "SPCX", "MSFT", "GOOGL", "TSM", "AMD"];

type Row = Record<string, any>;

/** Stateful PostgREST stand-in: eq/is filters, inserts, updates, and unique
 *  telegram_user_id on trials and links, because the claim logic depends on
 *  all four actually happening. */
class MockSupabase {
  tables: Record<string, Row[]> = {};
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, (req) => this.handle(req));
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.tables = {}; }
  seed(table: string, ...rows: Row[]) { (this.tables[table] ??= []).push(...rows); }
  rows(table: string) { return this.tables[table] ?? []; }

  private matches(row: Row, params: URLSearchParams): boolean {
    for (const [key, value] of params) {
      if (["select", "order", "limit", "offset"].includes(key)) continue;
      if (value.startsWith("eq.")) {
        if (String(row[key] ?? "") !== value.slice(3)) return false;
      } else if (value === "is.null") {
        if (row[key] !== null && row[key] !== undefined) return false;
      }
    }
    return true;
  }
  private uniqueViolation(table: string, candidate: Row, self?: Row): boolean {
    if (!["bcs_trials", "bcs_telegram_links"].includes(table)) return false;
    if (candidate.telegram_user_id == null) return false;
    return this.rows(table).some((r) =>
      r !== self && r.telegram_user_id != null &&
      Number(r.telegram_user_id) === Number(candidate.telegram_user_id));
  }
  private async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const table = url.pathname.replace("/rest/v1/", "");
    const text = await req.text();
    const body = text ? JSON.parse(text) : null;
    const rows = (this.tables[table] ??= []);
    if (req.method === "GET") {
      const found = rows.filter((r) => this.matches(r, url.searchParams));
      if ((req.headers.get("accept") ?? "").includes("pgrst.object")) {
        return found[0] ? Response.json(found[0]) : Response.json(
          { code: "PGRST116", message: "no rows", details: null, hint: null }, { status: 406 });
      }
      return Response.json(found);
    }
    if (req.method === "PATCH") {
      const targets = rows.filter((r) => this.matches(r, url.searchParams));
      for (const row of targets) {
        if (this.uniqueViolation(table, { ...row, ...body }, row)) {
          return Response.json(
            { code: "23505", message: "duplicate key value violates unique constraint", details: null, hint: null },
            { status: 409 });
        }
      }
      for (const row of targets) Object.assign(row, body);
      return new Response(null, { status: 204 });
    }
    if (req.method === "POST") {
      for (const row of Array.isArray(body) ? body : [body]) {
        if (this.uniqueViolation(table, row)) {
          return Response.json({ code: "23505", message: "duplicate key", details: null, hint: null }, { status: 409 });
        }
        rows.push(row);
      }
      return new Response(null, { status: 201 });
    }
    return new Response(null, { status: 204 });
  }
  async close() { await this.server.shutdown(); }
}

class MockTelegram {
  calls: Array<{ method: string; body: any }> = [];
  /** "chatId:userId" seats that really exist. */
  members = new Set<string>();
  /** Seats Telegram knows about but who left, versus never seen. */
  left = new Set<string>();
  forbiddenMints = new Set<string>();
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
      const method = new URL(req.url).pathname.split("/").pop() ?? "";
      const body = await req.json().catch(() => ({}));
      this.calls.push({ method, body });
      if (method === "createChatInviteLink") {
        if (this.forbiddenMints.has(String(body.chat_id))) {
          return Response.json({ ok: false, error_code: 400, description: "Bad Request: not enough rights to manage chat invite link" });
        }
        return Response.json({ ok: true, result: { invite_link: `https://t.me/+test-${TICKER_BY_CHAT[String(body.chat_id)]}-${this.calls.length}` } });
      }
      if (method === "getChatMember") {
        const seat = `${body.chat_id}:${body.user_id}`;
        if (this.members.has(seat)) return Response.json({ ok: true, result: { status: "member" } });
        if (this.left.has(seat)) return Response.json({ ok: true, result: { status: "left" } });
        return Response.json({ ok: false, error_code: 400, description: "Bad Request: user not found" });
      }
      if (method === "sendMessage") return Response.json({ ok: true, result: { message_id: 77 } });
      return Response.json({ ok: true, result: true });
    });
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.calls = []; this.members = new Set(); this.left = new Set(); this.forbiddenMints = new Set(); }
  of(method: string) { return this.calls.filter((c) => c.method === method); }
  join(ticker: string, userId: number) {
    this.members.add(`${CHAT_IDS[ticker]}:${userId}`);
    this.left.delete(`${CHAT_IDS[ticker]}:${userId}`);
  }
  leave(ticker: string, userId: number) {
    this.members.delete(`${CHAT_IDS[ticker]}:${userId}`);
    this.left.add(`${CHAT_IDS[ticker]}:${userId}`);
  }
  /** Text of the newest thing the member can see, edit or fresh message. */
  lastText(): string {
    const visible = this.calls.filter((c) => ["sendMessage", "editMessageText"].includes(c.method));
    return String(visible[visible.length - 1]?.body.text ?? "");
  }
  lastKeyboard(): any {
    const visible = this.calls.filter((c) => ["sendMessage", "editMessageText"].includes(c.method));
    return visible[visible.length - 1]?.body.reply_markup;
  }
  minted(): string[] {
    return this.of("createChatInviteLink").map((c) => TICKER_BY_CHAT[String(c.body.chat_id)]);
  }
  async close() { await this.server.shutdown(); }
}

async function startFunction(env: Record<string, string>) {
  const here = new URL(".", import.meta.url);
  const child = new Deno.Command(Deno.execPath(), {
    args: ["run", "--node-modules-dir=none", "--allow-net", "--allow-env", "--allow-read",
      new URL("serve_shim.ts", here).pathname, new URL("../telegram-bot/index.ts", here).href],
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
  throw new Error("telegram-bot did not start");
}

Deno.test("telegram-bot trial walkthrough", async (t) => {
  const supa = new MockSupabase();
  const tg = new MockTelegram();
  const child = await startFunction({
    SUPABASE_URL: `http://127.0.0.1:${supa.port}`,
    SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
    TELEGRAM_SUPPORT_BOT_TOKEN: "test-bot-token",
    TELEGRAM_WEBHOOK_SECRET: "wh-test",
    TELEGRAM_API_BASE: `http://127.0.0.1:${tg.port}`,
    ...Object.fromEntries(Object.entries(CHAT_IDS).map(([k, id]) => [`TELEGRAM_CHAT_ID_${k}`, id])),
  });
  const post = async (update: unknown) => {
    const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "wh-test" },
      body: JSON.stringify(update),
    });
    assertEquals(res.status, 200);
    await res.body?.cancel();
  };
  const start = (token: string, id: number, firstName = "Sam") =>
    post({ message: { text: `/start ${token}`, from: { id, username: "member", first_name: firstName } } });
  const say = (id: number, text = "hey") =>
    post({ message: { text, from: { id, username: "member" } } });
  const tap = (id: number, data: string) =>
    post({ callback_query: { id: `cb-${Math.random()}`, from: { id }, data,
      message: { message_id: 77, chat: { id } } } });

  const seedTrial = (opts: { endsInDays: number; email?: string; user?: string; token?: string }) => {
    const email = opts.email ?? "trial@example.com";
    const user = opts.user ?? "user_trial";
    const ends = new Date(Date.now() + opts.endsInDays * 24 * 3600 * 1000).toISOString();
    supa.seed("bcs_telegram_links", { id: `l-${user}`, user_id: user, email,
      link_token: opts.token ?? "tok-trial", telegram_user_id: null, linked_at: null, onboarding_state: null });
    supa.seed("bcs_entitlements", { user_id: user, email, plan: "full", plan_key: "full",
      entitlement_status: "active", allowed_tickers: LIVE,
      trial_started_at: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(), trial_ends_at: ends });
    supa.seed("bcs_trials", { id: `tr-${user}`, email, user_id: user, telegram_user_id: null,
      first_name: "Sam", last_name: "Lee", status: "active", ends_at: ends, granted_tickers: LIVE });
  };

  try {
    await t.step("a trial member walks all eleven, verified channel by channel", async () => {
      supa.reset(); tg.reset(); seedTrial({ endsInDays: 4.5 });
      await start("tok-trial", 4242);

      // One link, not eleven, and the greeting knows it's a trial.
      assertEquals(tg.minted(), ["SPY"]);
      const greeting = tg.lastText();
      assertStringIncludes(greeting, "Sam");
      assertStringIncludes(greeting, "free trial");
      assertStringIncludes(greeting, "5 days left");
      assertStringIncludes(greeting, "Eastern");
      assertStringIncludes(greeting, "no card on file");
      assertStringIncludes(greeting, "0 of 11 in");
      assertStringIncludes(greeting, "SPY signals");
      assertEquals(supa.rows("bcs_trials")[0].telegram_user_id, 4242);
      const buttons = tg.lastKeyboard().inline_keyboard.flat();
      assertEquals(buttons[0].url.startsWith("https://t.me/+test-SPY"), true);
      assertEquals(buttons.map((b: any) => b.callback_data).filter(Boolean),
        ["ob:joined:SPY", "ob:skip:SPY"]);

      // Tapping "I've joined" without joining doesn't check anything off.
      await tap(4242, "ob:joined:SPY");
      assertStringIncludes(tg.lastText(), "doesn't show you in");
      assertStringIncludes(tg.lastText(), "0 of 11 in");
      assertEquals(tg.minted(), ["SPY", "SPY"]); // a fresh link, same channel

      // A real join advances the same message.
      tg.join("SPY", 4242);
      await tap(4242, "ob:joined:SPY");
      assertEquals(tg.of("editMessageText").at(-1)?.body.message_id, 77);
      assertStringIncludes(tg.lastText(), "1 of 11 in");
      assertStringIncludes(tg.lastText(), "TSLA signals");

      // Skip keeps the walk moving.
      await tap(4242, "ob:skip:TSLA");
      assertStringIncludes(tg.lastText(), "META signals");
      assertEquals(supa.rows("bcs_telegram_links")[0].onboarding_state.skipped, ["TSLA"]);

      // A forged or stale button can't jump ahead to AMD.
      await tap(4242, "ob:joined:AMD");
      assertStringIncludes(tg.lastText(), "META signals");
      assertEquals(tg.minted().includes("AMD"), false);

      // Finish the rest the way a member would.
      for (const ticker of LIVE.slice(2)) {
        assertStringIncludes(tg.lastText(), `${ticker} signals`);
        tg.join(ticker, 4242);
        await tap(4242, `ob:joined:${ticker}`);
      }
      assertStringIncludes(tg.lastText(), "10 of 11 in");
      assertStringIncludes(tg.lastText(), "Still open");
      assertStringIncludes(tg.lastText(), "TSLA");
      assertEquals(tg.lastKeyboard().inline_keyboard.flat()[0].callback_data, "ob:skipped");

      // Skipped channels stay finishable.
      await tap(4242, "ob:skipped");
      assertStringIncludes(tg.lastText(), "TSLA signals");
      tg.join("TSLA", 4242);
      await tap(4242, "ob:joined:TSLA");
      assertStringIncludes(tg.lastText(), "11 of 11 in");
      assertStringIncludes(tg.lastText(), "That's everything");
      assertEquals(tg.lastKeyboard(), { inline_keyboard: [] });

      // Leaving a channel outside the chat is noticed on resume, with the
      // trial clock repeated plainly.
      tg.leave("CRM", 4242);
      await say(4242, "am I still in everything?");
      assertStringIncludes(tg.lastText(), "free trial");
      assertStringIncludes(tg.lastText(), "10 of 11 in");
      assertStringIncludes(tg.lastText(), "CRM signals");
    });

    await t.step("one trial per Telegram account, whichever email asks second", async () => {
      supa.reset(); tg.reset();
      seedTrial({ endsInDays: 5 });
      seedTrial({ endsInDays: 5, email: "second@example.com", user: "user_second", token: "tok-second" });
      await start("tok-trial", 4242);
      const mintsBefore = tg.minted().length;
      await start("tok-second", 4242);
      assertStringIncludes(tg.lastText(), "once per person");
      assertEquals(tg.minted().length, mintsBefore);
      const secondLink = supa.rows("bcs_telegram_links").find((r) => r.user_id === "user_second");
      assertEquals(secondLink?.telegram_user_id, null);
      assertEquals(supa.rows("bcs_trials")[1].telegram_user_id, null);

      // And this trial can't be shared to a different Telegram account.
      await start("tok-trial", 9999);
      assertStringIncludes(tg.lastText(), "once per person");
      assertEquals(tg.minted().length, mintsBefore);
    });

    await t.step("an expired trial gets the way back, never a link", async () => {
      supa.reset(); tg.reset(); seedTrial({ endsInDays: -0.1 });
      await start("tok-trial", 4242);
      assertStringIncludes(tg.lastText(), "trial has ended");
      assertStringIncludes(tg.lastText(), "https://pricing.bcs.ad");
      assertStringIncludes(tg.lastText(), "Nothing was charged");
      assertEquals(tg.minted(), []);
      // Even a join request from a still-linked expired trial is declined.
      supa.rows("bcs_telegram_links")[0].telegram_user_id = 4242;
      await post({ chat_join_request: { from: { id: 4242 }, chat: { id: Number(CHAT_IDS.SPY) } } });
      assertEquals(tg.of("approveChatJoinRequest").length, 0);
      assertEquals(tg.of("declineChatJoinRequest").length, 1);
    });

    await t.step("a channel the bot can't invite into is named, logged, skippable", async () => {
      supa.reset(); tg.reset(); seedTrial({ endsInDays: 5 });
      tg.forbiddenMints.add(CHAT_IDS.SPY);
      await start("tok-trial", 4242);
      assertStringIncludes(tg.lastText(), "couldn't create your SPY link");
      const data = tg.lastKeyboard().inline_keyboard.flat().map((b: any) => b.callback_data);
      assertEquals(data, ["ob:retry:SPY", "ob:skip:SPY"]);
      const errors = supa.rows("bcs_telegram_actions").filter((a) => a.status === "error");
      assertEquals(errors.length, 1);
      assertEquals(errors[0].ticker, "SPY");
      await tap(4242, "ob:skip:SPY");
      assertStringIncludes(tg.lastText(), "TSLA signals");
    });

    await t.step("paid Signum walks today's six, MSFT in and NVDA out, no trial talk", async () => {
      supa.reset(); tg.reset();
      supa.seed("bcs_telegram_links", { id: "l1", user_id: "user_1", email: "m@example.com",
        link_token: "tok123", telegram_user_id: null, linked_at: null, onboarding_state: null });
      supa.seed("bcs_entitlements", { user_id: "user_1", email: "m@example.com", plan: "bundle",
        entitlement_status: "active", allowed_tickers: ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"] });
      // A past trial under this Telegram account doesn't block a paid member.
      supa.seed("bcs_trials", { id: "tr-old", email: "old@example.com", telegram_user_id: 4242, status: "expired" });
      await start("tok123", 4242);
      assertEquals(tg.lastText().includes("trial"), false);
      assertStringIncludes(tg.lastText(), "0 of 6 in");
      for (const ticker of ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"]) {
        assertStringIncludes(tg.lastText(), `${ticker} signals`);
        tg.join(ticker, 4242);
        await tap(4242, `ob:joined:${ticker}`);
      }
      assertStringIncludes(tg.lastText(), "6 of 6 in");
      assertEquals(tg.minted(), ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"]);
    });

    await t.step("an unlinked stranger gets the connect step, nothing else", async () => {
      supa.reset(); tg.reset();
      await say(31337, "hello?");
      assertStringIncludes(tg.lastText(), "Connect Telegram");
      assertEquals(tg.minted(), []);
    });
  } finally {
    child.kill(); await child.status; await supa.close(); await tg.close();
  }
});
