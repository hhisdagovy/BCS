/**
 * The trial, front to back, on a compressed clock.
 *
 * Five real functions run at once as child processes (trial-signup,
 * member-onboarding, telegram-bot, trial-lifecycle, and
 * stripe-checkout-fulfillment), and one member's whole week passes
 * through all of them against shared mocks: a stateful PostgREST and
 * Auth, a Telegram Bot API that knows who really sits in which channel,
 * a mail inbox, and the one Stripe endpoint fulfillment calls. The bot
 * connect uses the token pulled out of the actual welcome email, the
 * Stripe webhook carries a real signature, and day eight arrives through
 * trial-lifecycle's injected { now }, so the proof doesn't take a week.
 *
 * What this can't prove, because the edges are mocks: a human tapping
 * through Telegram, a real card charge, real mail delivery, and the
 * database schema itself (the mock enforces the unique constraints the
 * code leans on, but it will happily store a column the migration never
 * added).
 *
 * Run: deno test --allow-net --allow-env --allow-run --allow-read supabase/functions/tests/trial_front_to_back_test.ts
 */

import { assertEquals, assertStringIncludes } from "jsr:@std/assert";
import { entitledTickers } from "../_shared/entitlements.ts";
import { formatTrialEnd } from "../_shared/trial.ts";

const freePort = () => {
  const l = Deno.listen({ port: 0 });
  const p = (l.addr as Deno.NetAddr).port;
  l.close();
  return p;
};
const CHAT_IDS: Record<string, string> = {
  SPY: "-1001", TSLA: "-1002", META: "-1003", AAPL: "-1004", AMZN: "-1005",
  CRM: "-1006", SPCX: "-1007", MSFT: "-1008", GOOGL: "-1009", TSM: "-1010",
  AMD: "-1011", NVDA: "-1012",
};
const TICKER_BY_CHAT = Object.fromEntries(Object.entries(CHAT_IDS).map(([t, id]) => [id, t]));
const LIVE = ["SPY", "TSLA", "META", "AAPL", "AMZN", "CRM", "SPCX", "MSFT", "GOOGL", "TSM", "AMD"];
const SIGNUM = ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"];
const DAY = 24 * 3600 * 1000;
const BOT = "BCSTestBot";

type Row = Record<string, any>;

/**
 * PostgREST and Auth in one mock, because the functions treat them as one
 * Supabase and the trial crosses both constantly (signup creates the auth
 * user, the dashboard validates its session, fulfillment finds it again).
 * The database side keeps real rows: filters the code uses, upserts on
 * their conflict column, count heads for the signup limiter, conditional
 * updates that return what they touched, and the unique constraints that
 * carry the one-trial rules. Columns aren't checked against a schema.
 */
class MockSupabase {
  tables: Record<string, Row[]> = {};
  users: Row[] = [];
  /** Session tokens Auth accepts, keyed to the user they sign in. The test
   *  mints one after signup, standing in for the set-password login the
   *  mock can't really perform. */
  sessions = new Map<string, string>();
  recoveryLinks: string[] = [];
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, (req) => this.handle(req));
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.tables = {}; this.users = []; this.sessions.clear(); this.recoveryLinks = []; }
  rows(table: string) { return this.tables[table] ?? []; }
  one(table: string, key: string, value: unknown) {
    return this.rows(table).find((r) => String(r[key] ?? "") === String(value));
  }
  sessionFor(email: string): string {
    const user = this.users.find((u) => u.email === email);
    if (!user) throw new Error(`no auth user for ${email}`);
    const token = `jwt-${user.id}`;
    this.sessions.set(token, user.id);
    return token;
  }

  private matches(row: Row, params: URLSearchParams): boolean {
    for (const [key, value] of params) {
      if (["select", "order", "limit", "offset", "on_conflict"].includes(key)) continue;
      const cell = row[key];
      const [op, ...rest] = value.split(".");
      const arg = rest.join(".");
      if (op === "eq") { if (String(cell ?? "") !== arg) return false; }
      else if (op === "neq") { if (String(cell ?? "") === arg) return false; }
      else if (op === "is") { if (arg === "null" && cell != null) return false; }
      else if (op === "not") { if (arg === "is.null" && cell == null) return false; }
      else if (op === "ilike") {
        const wanted = arg.replace(/\\(.)/g, "$1").toLowerCase();
        if (String(cell ?? "").toLowerCase() !== wanted) return false;
      } else if (op === "in") {
        if (!arg.replace(/^\(|\)$/g, "").split(",").includes(String(cell ?? ""))) return false;
      } else if (["gt", "gte", "lt", "lte"].includes(op)) {
        // ISO timestamps and plain numbers both order correctly as the
        // strings PostgREST sends, and a missing cell matches nothing.
        if (cell == null) return false;
        const a = String(cell);
        if (op === "gt" && !(a > arg)) return false;
        if (op === "gte" && !(a >= arg)) return false;
        if (op === "lt" && !(a < arg)) return false;
        if (op === "lte" && !(a <= arg)) return false;
      }
    }
    return true;
  }
  /** The constraints the code leans on. A null never collides, which is
   *  what lets a hundred unclaimed trials share no Telegram account. */
  private uniqueViolation(table: string, candidate: Row, self?: Row): string | null {
    const constraints: Record<string, string[]> = {
      bcs_trials: ["email", "telegram_user_id"],
      bcs_telegram_links: ["telegram_user_id"],
    };
    for (const column of constraints[table] ?? []) {
      if (candidate[column] == null) continue;
      if (this.rows(table).some((r) => r !== self && r[column] != null &&
        String(r[column]) === String(candidate[column]))) return column;
    }
    return null;
  }
  private conflict(column: string) {
    return Response.json(
      { code: "23505", message: `duplicate key value violates unique constraint on ${column}`, details: null, hint: null },
      { status: 409 });
  }

  private async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const text = await req.text();
    const body = text ? JSON.parse(text) : null;
    if (path.startsWith("/auth/v1/")) return this.handleAuth(req, url, body);

    const table = path.replace("/rest/v1/", "");
    const rows = (this.tables[table] ??= []);
    const representation = (req.headers.get("prefer") ?? "").includes("return=representation");
    if (req.method === "HEAD" || req.method === "GET") {
      let found = rows.filter((r) => this.matches(r, url.searchParams));
      const count = found.length;
      const limit = Number(url.searchParams.get("limit") ?? 0);
      if (limit) found = found.slice(0, limit);
      const headers = { "content-range": count ? `0-${count - 1}/${count}` : "*/0" };
      if (req.method === "HEAD") return new Response(null, { headers });
      if ((req.headers.get("accept") ?? "").includes("pgrst.object")) {
        return found[0] ? Response.json(found[0], { headers }) : Response.json(
          { code: "PGRST116", message: "no rows", details: null, hint: null }, { status: 406 });
      }
      return Response.json(found, { headers });
    }
    if (req.method === "PATCH") {
      const targets = rows.filter((r) => this.matches(r, url.searchParams));
      for (const row of targets) {
        const column = this.uniqueViolation(table, { ...row, ...body }, row);
        if (column) return this.conflict(column);
      }
      for (const row of targets) Object.assign(row, body);
      return representation ? Response.json(targets) : new Response(null, { status: 204 });
    }
    if (req.method === "POST") {
      const onConflict = url.searchParams.get("on_conflict");
      const written: Row[] = [];
      for (const incoming of Array.isArray(body) ? body : [body]) {
        const existing = onConflict
          ? rows.find((r) => onConflict.split(",").every((c) => String(r[c] ?? "") === String(incoming[c] ?? "")))
          : undefined;
        if (existing) {
          const column = this.uniqueViolation(table, { ...existing, ...incoming }, existing);
          if (column) return this.conflict(column);
          Object.assign(existing, incoming);
          written.push(existing);
          continue;
        }
        const column = this.uniqueViolation(table, incoming);
        if (column) return this.conflict(column);
        // Database defaults the code relies on: an id to point at, and a
        // created_at the signup limiter can count inside its window.
        const row = {
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...incoming,
        };
        rows.push(row);
        written.push(row);
      }
      if (!representation) return new Response(null, { status: 201 });
      if ((req.headers.get("accept") ?? "").includes("pgrst.object")) return Response.json(written[0]);
      return Response.json(written);
    }
    if (req.method === "DELETE") {
      this.tables[table] = rows.filter((r) => !this.matches(r, url.searchParams));
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 204 });
  }

  private handleAuth(req: Request, url: URL, body: any): Response {
    const path = url.pathname;
    if (path === "/auth/v1/user") {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
      const user = this.users.find((u) => u.id === this.sessions.get(token));
      return user ? Response.json(user) : Response.json(
        { code: 401, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 401 });
    }
    if (path === "/auth/v1/admin/users" && req.method === "GET") {
      return Response.json({ users: this.users, aud: "authenticated" });
    }
    if (path === "/auth/v1/admin/users" && req.method === "POST") {
      if (this.users.some((u) => u.email === body.email)) {
        return Response.json(
          { code: 422, error_code: "email_exists", msg: "A user with this email address has already been registered" },
          { status: 422 });
      }
      const user = {
        id: crypto.randomUUID(), email: body.email, aud: "authenticated", role: "authenticated",
        app_metadata: {}, user_metadata: body.user_metadata ?? {},
        email_confirmed_at: new Date().toISOString(), created_at: new Date().toISOString(),
      };
      this.users.push(user);
      return Response.json(user);
    }
    if (path === "/auth/v1/admin/generate_link") {
      const redirect = url.searchParams.get("redirect_to") ?? body.redirectTo ?? "";
      const link = `http://127.0.0.1:${this.port}/auth/v1/verify?token=mock-recovery-${this.recoveryLinks.length + 1}` +
        `&type=recovery&redirect_to=${encodeURIComponent(redirect)}`;
      this.recoveryLinks.push(link);
      const user = this.users.find((u) => u.email === body.email) ?? {};
      return Response.json({ ...user, action_link: link, email_otp: "000000",
        hashed_token: "mock", redirect_to: redirect, verification_type: "recovery" });
    }
    const byId = path.match(/^\/auth\/v1\/admin\/users\/(.+)$/);
    if (byId) {
      const user = this.users.find((u) => u.id === byId[1]);
      if (!user) return Response.json({ code: 404, msg: "User not found" }, { status: 404 });
      if (req.method === "PUT" && body?.user_metadata) user.user_metadata = body.user_metadata;
      return Response.json(user);
    }
    return Response.json({ code: 404, msg: `unmocked auth path ${path}` }, { status: 404 });
  }
  async close() { await this.server.shutdown(); }
}

/** The Bot API with real seats: joining is the test's job, the way tapping
 *  an invite is the member's, and a ban actually empties the seat. */
class MockTelegram {
  calls: Array<{ method: string; body: any }> = [];
  members = new Set<string>();
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
      const method = new URL(req.url).pathname.split("/").pop() ?? "";
      const body = await req.json().catch(() => ({}));
      this.calls.push({ method, body });
      if (method === "createChatInviteLink") {
        return Response.json({ ok: true, result: { invite_link: `https://t.me/+test-${TICKER_BY_CHAT[String(body.chat_id)]}-${this.calls.length}` } });
      }
      if (method === "getChatMember") {
        return this.members.has(`${body.chat_id}:${body.user_id}`)
          ? Response.json({ ok: true, result: { status: "member" } })
          : Response.json({ ok: false, error_code: 400, description: "Bad Request: user not found" });
      }
      if (method === "banChatMember") {
        this.members.delete(`${body.chat_id}:${body.user_id}`);
        return Response.json({ ok: true, result: true });
      }
      if (method === "sendMessage") return Response.json({ ok: true, result: { message_id: 77 } });
      return Response.json({ ok: true, result: true });
    });
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.calls = []; this.members = new Set(); }
  of(method: string) { return this.calls.filter((c) => c.method === method); }
  join(ticker: string, userId: number) { this.members.add(`${CHAT_IDS[ticker]}:${userId}`); }
  seats(userId: number) { return LIVE.filter((t) => this.members.has(`${CHAT_IDS[t]}:${userId}`)); }
  banned(userId: number) {
    return this.of("banChatMember").filter((c) => Number(c.body.user_id) === userId)
      .map((c) => TICKER_BY_CHAT[String(c.body.chat_id)]);
  }
  minted() { return this.of("createChatInviteLink").map((c) => TICKER_BY_CHAT[String(c.body.chat_id)]); }
  /** Direct messages to one member, newest last. Walkthrough edits aren't
   *  messages, so a lifecycle note can't hide inside one. */
  dms(userId: number): string[] {
    return this.of("sendMessage").filter((c) => Number(c.body.chat_id) === userId)
      .map((c) => String(c.body.text ?? ""));
  }
  lastText(): string {
    const visible = this.calls.filter((c) => ["sendMessage", "editMessageText"].includes(c.method));
    return String(visible[visible.length - 1]?.body.text ?? "");
  }
  async close() { await this.server.shutdown(); }
}

/** Resend's shape, since that's the provider the test configures. The
 *  Postmark path shares the same compose step and the same base override. */
class MockMail {
  sent: Array<{ to: string; subject: string; text: string; html: string }> = [];
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
      const body = await req.json().catch(() => ({}));
      this.sent.push({
        to: Array.isArray(body.to) ? body.to[0] : body.To,
        subject: body.subject ?? body.Subject,
        text: body.text ?? body.TextBody,
        html: body.html ?? body.HtmlBody,
      });
      return Response.json({ id: `mail-${this.sent.length}` });
    });
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.sent = []; }
  to(email: string) { return this.sent.filter((m) => m.to === email); }
  last(email: string) { return this.to(email).at(-1); }
  async close() { await this.server.shutdown(); }
}

/** Only the endpoint fulfillment calls after verifying the signature:
 *  retrieving the paid session. The signature itself is real. */
class MockStripe {
  sessions = new Map<string, Row>();
  retrieves: string[] = [];
  server: Deno.HttpServer;
  port: number;
  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, (req) => {
      const path = new URL(req.url).pathname;
      const match = path.match(/^\/v1\/checkout\/sessions\/(.+)$/);
      if (match && this.sessions.has(match[1])) {
        this.retrieves.push(match[1]);
        return Response.json(this.sessions.get(match[1]));
      }
      return Response.json({ error: { message: `unmocked Stripe path ${path}` } }, { status: 404 });
    });
    this.port = (this.server.addr as Deno.NetAddr).port;
  }
  reset() { this.sessions.clear(); this.retrieves = []; }
  async close() { await this.server.shutdown(); }
}

async function startFunction(dir: string, env: Record<string, string>) {
  const port = freePort();
  const here = new URL(".", import.meta.url);
  const debug = Deno.env.get("BCS_TEST_DEBUG") ? "inherit" : "null";
  const child = new Deno.Command(Deno.execPath(), {
    args: ["run", "--node-modules-dir=none", "--allow-net", "--allow-env", "--allow-read",
      new URL("serve_shim.ts", here).pathname, new URL(`../${dir}/index.ts`, here).href],
    env: { ...env, TEST_FUNC_PORT: String(port) },
    stdout: debug, stderr: debug,
  }).spawn();
  for (let i = 0; i < 200; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`, { method: "OPTIONS" });
      await res.body?.cancel();
      return { child, port };
    } catch { /* not up yet */ }
  }
  child.kill();
  throw new Error(`${dir} did not start`);
}

async function stripeSignature(payload: string, secret: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`));
  const v1 = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=${v1}`;
}

Deno.test("the trial front to back, day zero to day eight and through checkout", async (t) => {
  const supa = new MockSupabase();
  const tg = new MockTelegram();
  const mail = new MockMail();
  const stripe = new MockStripe();
  const env = {
    SUPABASE_URL: `http://127.0.0.1:${supa.port}`,
    SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
    SUPABASE_ANON_KEY: "test-anon-key",
    TELEGRAM_SUPPORT_BOT_TOKEN: "test-bot-token",
    TELEGRAM_SUPPORT_BOT_USERNAME: BOT,
    TELEGRAM_WEBHOOK_SECRET: "wh-test",
    TELEGRAM_API_BASE: `http://127.0.0.1:${tg.port}`,
    BCS_MAIL_API_BASE: `http://127.0.0.1:${mail.port}`,
    RESEND_API_KEY: "re_test_dummy",
    POSTMARK_SERVER_TOKEN: "",
    FULFILLMENT_FROM_EMAIL: "support@bcs.ad",
    APP_LOGIN_URL: "https://dashboard.bcs.ad/",
    APP_SET_PASSWORD_REDIRECT_URL: "",
    STRIPE_SECRET_KEY: "sk_test_dummy",
    STRIPE_WEBHOOK_SECRET: "whsec_test",
    STRIPE_API_BASE: `http://127.0.0.1:${stripe.port}`,
    ...Object.fromEntries(Object.entries(CHAT_IDS).map(([k, id]) => [`TELEGRAM_CHAT_ID_${k}`, id])),
  };
  const fns: Record<string, { child: Deno.ChildProcess; port: number }> = {};
  for (const dir of ["trial-signup", "member-onboarding", "telegram-bot", "trial-lifecycle",
    "stripe-checkout-fulfillment"]) {
    fns[dir] = await startFunction(dir, env);
  }
  const reset = () => { supa.reset(); tg.reset(); mail.reset(); stripe.reset(); };

  let ipCounter = 0;
  const signup = async (first: string, email: string) => {
    const res = await fetch(`http://127.0.0.1:${fns["trial-signup"].port}/`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `203.0.113.${++ipCounter}` },
      body: JSON.stringify({ first_name: first, last_name: "Lee", email, terms_accepted: true }),
    });
    return { status: res.status, json: await res.json() };
  };
  const dashboard = async (email: string, body: Row = { action: "fetch_state" }) => {
    const res = await fetch(`http://127.0.0.1:${fns["member-onboarding"].port}/`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${supa.sessionFor(email)}` },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    assertEquals(res.status, 200, JSON.stringify(json));
    return json.data;
  };
  const botPost = async (update: unknown) => {
    const res = await fetch(`http://127.0.0.1:${fns["telegram-bot"].port}/`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "wh-test" },
      body: JSON.stringify(update),
    });
    assertEquals(res.status, 200);
    await res.body?.cancel();
  };
  const botStart = (token: string, id: number, first = "Sam") =>
    botPost({ message: { text: `/start ${token}`, from: { id, username: "member", first_name: first } } });
  const tap = (id: number, data: string) =>
    botPost({ callback_query: { id: `cb-${Math.random()}`, from: { id }, data,
      message: { message_id: 77, chat: { id } } } });
  /** The token the member actually received, out of the welcome email. */
  const emailedToken = (email: string) => {
    const match = mail.to(email)[0]?.text.match(new RegExp(`https://t\\.me/${BOT}\\?start=(\\S+)`));
    if (!match) throw new Error(`no bot deep link in the welcome email to ${email}`);
    return match[1];
  };
  const walkAllEleven = async (id: number) => {
    for (const ticker of LIVE) {
      assertStringIncludes(tg.lastText(), `${ticker} signals`);
      tg.join(ticker, id);
      await tap(id, `ob:joined:${ticker}`);
    }
    assertStringIncludes(tg.lastText(), "11 of 11 in");
  };
  const lifecycle = async (now: Date) => {
    const res = await fetch(`http://127.0.0.1:${fns["trial-lifecycle"].port}/`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer test-service-key" },
      body: JSON.stringify({ now: now.toISOString() }),
    });
    const json = await res.json();
    assertEquals(res.status, 200, JSON.stringify(json));
    assertEquals(json.errors, []);
    return json;
  };
  /** A paid founding checkout, delivered the way Stripe delivers it: a
   *  signed checkout.session.completed whose session fulfillment then
   *  retrieves itself. */
  let purchaseCounter = 0;
  const pay = async (email: string, productKey: string, amount: number, name: string) => {
    const n = ++purchaseCounter;
    const sessionId = `cs_test_trial_${n}`;
    stripe.sessions.set(sessionId, {
      id: sessionId, object: "checkout.session", payment_status: "paid", status: "complete",
      amount_total: amount, currency: "usd", customer: `cus_test_${n}`,
      payment_intent: `pi_test_${n}`, customer_email: email,
      customer_details: { email, name },
      metadata: { product_key: productKey, source: "pricing_sheet" },
      total_details: { amount_discount: 0 }, discounts: [],
      line_items: { data: [{ id: `li_${n}`, description: name,
        price: { id: `price_test_${n}`, metadata: {}, product: { id: `prod_${n}`, metadata: {} } } }] },
    });
    const payload = JSON.stringify({ id: `evt_trial_${n}`, object: "event", api_version: "2024-06-20",
      type: "checkout.session.completed", data: { object: { id: sessionId, object: "checkout.session" } } });
    const deliver = async () => {
      const res = await fetch(`http://127.0.0.1:${fns["stripe-checkout-fulfillment"].port}/`, {
        method: "POST",
        headers: { "content-type": "application/json",
          "stripe-signature": await stripeSignature(payload, "whsec_test") },
        body: payload,
      });
      return { status: res.status, json: await res.json() };
    };
    const first = await deliver();
    assertEquals(first.status, 200, JSON.stringify(first.json));
    return { ...first, sessionId, redeliver: deliver };
  };
  /** Signup through the bot walkthrough, for the conversion stories. */
  const memberInAllEleven = async (first: string, email: string, tgId: number) => {
    assertEquals((await signup(first, email)).status, 200);
    await botStart(emailedToken(email), tgId, first);
    await walkAllEleven(tgId);
    assertEquals(tg.seats(tgId), LIVE);
    return supa.one("bcs_trials", "email", email)!;
  };

  try {
    await t.step("signup to day eight: welcome, dashboard, walkthrough, warning, expiry", async () => {
      reset();
      const email = "sam@example.com";
      const tgId = 4242;

      // Day zero, the front door.
      const before = Date.now();
      const started = await signup("Sam", email);
      assertEquals(started.status, 200);
      assertEquals(started.json.ok, true);
      const trial = supa.one("bcs_trials", "email", email)!;
      const entitlement = supa.one("bcs_entitlements", "email", email)!;
      assertEquals(trial.status, "active");
      assertEquals(trial.granted_tickers, LIVE);
      assertEquals(Date.parse(trial.ends_at) - Date.parse(trial.started_at), 7 * DAY);
      assertEquals(Date.parse(trial.started_at) >= before, true);
      assertEquals([entitlement.plan, entitlement.entitlement_status, entitlement.product_key],
        ["full", "active", "trial"]);
      assertEquals(entitlement.trial_ends_at, trial.ends_at);
      assertEquals(supa.one("bcs_channel_access", "user_id", trial.user_id)?.telegram_channels, LIVE);
      assertEquals(supa.users.length, 1);
      assertEquals(supa.users[0].user_metadata.setup_completed, true);

      // The welcome email carries the whole deal, and its bot link is the
      // token in the database, not a second one minted for the email.
      const welcome = mail.to(email)[0];
      assertEquals(mail.to(email).length, 1);
      assertStringIncludes(welcome.subject, "7-day trial");
      assertStringIncludes(welcome.text, supa.recoveryLinks[0]); // the set-password link Auth issued
      assertEquals(welcome.text.includes("mock-recovery"), true);
      assertStringIncludes(welcome.text, formatTrialEnd(trial.ends_at));
      assertStringIncludes(welcome.text, "Eastern");
      assertStringIncludes(welcome.text, "no card on file");
      assertStringIncludes(welcome.text, "11 live Signal Engines");
      const link = supa.one("bcs_telegram_links", "user_id", trial.user_id)!;
      assertEquals(emailedToken(email), link.link_token);

      // The dashboard agrees: eleven channels, a trial by name, seven days.
      const state = await dashboard(email);
      assertEquals(state.trial, { isTrial: true, startedAt: trial.started_at,
        endsAt: trial.ends_at, daysLeft: 7, expired: false });
      assertEquals(state.allowedTickers, LIVE);
      assertEquals(state.telegramChannels.map((c: Row) => c.ticker), LIVE);
      assertEquals(state.setupCompleted, true);
      assertEquals(state.profile.firstName, "Sam");
      assertEquals(state.accessRevoked, false);

      // The emailed link opens the bot. Ten joins, one skip, then the skip
      // finished, each join verified against the mock's seats.
      await botStart(emailedToken(email), tgId);
      assertStringIncludes(tg.lastText(), "free trial");
      assertStringIncludes(tg.lastText(), "0 of 11 in");
      assertEquals(supa.one("bcs_trials", "email", email)?.telegram_user_id, tgId);
      for (const ticker of LIVE) {
        assertStringIncludes(tg.lastText(), `${ticker} signals`);
        if (ticker === "META") { await tap(tgId, "ob:skip:META"); continue; }
        tg.join(ticker, tgId);
        await tap(tgId, `ob:joined:${ticker}`);
      }
      assertStringIncludes(tg.lastText(), "10 of 11 in");
      assertEquals(tg.seats(tgId), LIVE.filter((x) => x !== "META"));
      await tap(tgId, "ob:skipped");
      assertStringIncludes(tg.lastText(), "META signals");
      tg.join("META", tgId);
      await tap(tgId, "ob:joined:META");
      assertStringIncludes(tg.lastText(), "11 of 11 in");
      assertEquals(tg.seats(tgId), LIVE);

      // Twelve hours from the end, the warning goes out once. The cron
      // running again fifteen minutes later sends nothing.
      const ends = new Date(trial.ends_at);
      const warned = await lifecycle(new Date(ends.getTime() - 12 * 3600 * 1000));
      assertEquals(warned.warned, [email]);
      assertEquals(warned.expired, []);
      assertStringIncludes(mail.last(email)!.subject, "ends tomorrow");
      assertStringIncludes(mail.last(email)!.text, formatTrialEnd(trial.ends_at));
      assertStringIncludes(mail.last(email)!.text, "no card on file");
      assertStringIncludes(tg.dms(tgId).at(-1)!, "Your trial ends");
      const mailsAfterWarning = mail.to(email).length;
      const dmsAfterWarning = tg.dms(tgId).length;
      const again = await lifecycle(new Date(ends.getTime() - 11 * 3600 * 1000));
      assertEquals(again.warned, []);
      assertEquals(mail.to(email).length, mailsAfterWarning);
      assertEquals(tg.dms(tgId).length, dmsAfterWarning);

      // The date closes the door on its own. Before any cron notices, the
      // gate every reader shares already says no channels.
      const rowBeforeCron = { ...supa.one("bcs_entitlements", "email", email) };
      assertEquals(rowBeforeCron.entitlement_status, "active"); // cron hasn't run
      assertEquals(entitledTickers(rowBeforeCron, new Date(ends.getTime() - 1000)), LIVE);
      assertEquals(entitledTickers(rowBeforeCron, ends), []);
      assertEquals(entitledTickers(rowBeforeCron, new Date(ends.getTime() + DAY)), []);

      // Day eight. Revoked, kicked from exactly the eleven granted, seats
      // empty, and told why in both places with the way back attached.
      const expired = await lifecycle(new Date(ends.getTime() + DAY));
      assertEquals(expired.expired.map((e: Row) => e.email), [email]);
      assertEquals(expired.expired[0].kick.kicked, LIVE);
      assertEquals(expired.expired[0].kick.failures, []);
      assertEquals(tg.banned(tgId), LIVE); // exactly the grant, NVDA never touched
      assertEquals(tg.seats(tgId), []);
      const revoked = supa.one("bcs_entitlements", "email", email)!;
      assertEquals([revoked.entitlement_status, revoked.revocation_reason], ["revoked", "trial_expired"]);
      assertEquals(supa.one("bcs_channel_access", "user_id", trial.user_id)?.telegram_channels, []);
      const ledger = supa.one("bcs_trials", "email", email)!;
      assertEquals(ledger.status, "expired");
      assertEquals(ledger.kick_result.kicked, LIVE);
      assertEquals(supa.rows("bcs_telegram_actions").filter((a) => a.action === "kick").length, 11);
      const goodbye = mail.last(email)!;
      assertStringIncludes(goodbye.subject, "trial has ended");
      assertStringIncludes(goodbye.text, "7 days are up");
      assertStringIncludes(goodbye.text, "Nothing was charged");
      assertStringIncludes(goodbye.text, "https://pricing.bcs.ad/");
      assertStringIncludes(tg.dms(tgId).at(-1)!, "7 days are up");
      assertStringIncludes(tg.dms(tgId).at(-1)!, "https://pricing.bcs.ad/");

      // The dashboard shows the closed door with the reason on it, and a
      // second cron pass does nothing at all.
      const closed = await dashboard(email);
      assertEquals(closed.accessRevoked, true);
      assertEquals(closed.telegramChannels, []);
      assertEquals(closed.trial.isTrial, true);
      const rerun = await lifecycle(new Date(ends.getTime() + 2 * DAY));
      assertEquals([rerun.warned, rerun.expired], [[], []]);
      assertEquals(tg.banned(tgId), LIVE);
      assertEquals(mail.last(email)!.subject, goodbye.subject);
    });

    await t.step("a second trial doesn't happen, by email or by Telegram account", async () => {
      // Same world as the story above: Sam's trial is expired, and that
      // history is exactly what both refusals have to read.
      const email = "sam@example.com";
      const tgId = 4242;
      const retry = await signup("Sam", email);
      assertEquals(retry.status, 200);
      assertEquals(retry.json, { ok: true,
        message: "Check your email. Your password link and your Telegram connect link are on their way." });
      assertStringIncludes(mail.last(email)!.subject, "already had its trial");
      assertStringIncludes(mail.last(email)!.text, "https://pricing.bcs.ad/");
      assertEquals(supa.rows("bcs_trials").filter((r) => r.email === email).length, 1);
      assertEquals(supa.one("bcs_entitlements", "email", email)?.entitlement_status, "revoked");
      assertEquals(supa.users.filter((u) => u.email === email).length, 1);
      assertEquals(tg.seats(tgId), []);

      // A fresh email gets a trial, because signup can't know who's typing.
      // The Telegram account is where the person shows up, and the bot
      // refuses there before minting a single invite.
      const second = "sam-again@example.com";
      assertEquals((await signup("Sam", second)).status, 200);
      const mintsBefore = tg.minted().length;
      await botStart(emailedToken(second), tgId);
      assertStringIncludes(tg.lastText(), "once per person");
      assertEquals(tg.minted().length, mintsBefore);
      assertEquals(supa.one("bcs_trials", "email", second)?.telegram_user_id ?? null, null);
      assertEquals(tg.seats(tgId), []);
    });

    await t.step("Vigil: the real webhook converts, the pick closes ten, day thirty kicks nothing", async () => {
      reset();
      const email = "vicky@example.com";
      const tgId = 5151;
      const trial = await memberInAllEleven("Vicky", email, tgId);
      const ends = new Date(trial.ends_at);

      const purchase = await pay(email, "single_channel", 199500, "Vicky Lee");
      assertEquals(purchase.json.fulfilled, true);
      assertEquals(stripe.retrieves, [purchase.sessionId]);
      const paid = supa.one("bcs_entitlements", "email", email)!;
      assertEquals([paid.plan, paid.entitlement_status], ["single", "pending_channel_selection"]);
      assertEquals([paid.trial_started_at, paid.trial_ends_at], [null, null]);
      const ledger = supa.one("bcs_trials", "email", email)!;
      assertEquals([ledger.status, ledger.converted_plan, ledger.converted_session_id],
        ["converted", "single", purchase.sessionId]);
      assertEquals(ledger.kick_result ?? null, null);
      assertEquals(tg.seats(tgId), LIVE); // nobody knows which ten until she picks
      assertStringIncludes(mail.last(email)!.text, "Vigil");
      assertStringIncludes(mail.last(email)!.text, "ticker selection is pending");
      const state = await dashboard(email);
      assertEquals(state.pendingTickerSelection, true);
      assertEquals(state.trial.isTrial, false);

      // Stripe redelivers events. The duplicate changes nothing.
      const duplicate = await purchase.redeliver();
      assertEquals(duplicate.json.duplicate, true);
      assertEquals(tg.banned(tgId), []);

      // She picks SPY on the dashboard, and the other ten close in that
      // same call, named everywhere she's told.
      const picked = await dashboard(email, { action: "complete_setup",
        profile: { firstName: "Vicky", lastName: "Lee" }, selectedTicker: "SPY" });
      const ten = LIVE.filter((x) => x !== "SPY");
      assertEquals(picked.trialConversion, { keeping: "SPY", closed: ten });
      assertEquals(tg.banned(tgId), ten);
      assertEquals(tg.seats(tgId), ["SPY"]);
      assertEquals(picked.allowedTickers, ["SPY"]);
      assertEquals(picked.entitlementStatus, "active");
      assertStringIncludes(mail.last(email)!.subject, "Vigil");
      assertStringIncludes(mail.last(email)!.text, "closed TSLA, META");
      assertStringIncludes(mail.last(email)!.text, "SPY stays exactly where you left it");
      assertStringIncludes(tg.dms(tgId).at(-1)!, "closed the other ten here on purpose");
      assertEquals(supa.one("bcs_trials", "email", email)?.kick_result.closed, ten);

      // The clock that would have expired her now can't see her at all.
      const day30 = await lifecycle(new Date(ends.getTime() + 23 * DAY));
      assertEquals([day30.warned, day30.expired, day30.vigilClosed], [[], [], []]);
      assertEquals(tg.banned(tgId), ten);
      assertEquals(tg.seats(tgId), ["SPY"]);
      assertEquals((await dashboard(email)).allowedTickers, ["SPY"]);
    });

    await t.step("a Vigil buyer who never picks loses the eleven after two days, and the pick still works", async () => {
      reset();
      const email = "pat@example.com";
      const tgId = 8181;
      await memberInAllEleven("Pat", email, tgId);
      const purchase = await pay(email, "single_channel", 199500, "Pat Lee");
      assertEquals(purchase.json.fulfilled, true);
      const convertedAt = Date.parse(supa.one("bcs_trials", "email", email)!.converted_at);

      // Inside the grace window the sweep leaves him alone.
      const early = await lifecycle(new Date(convertedAt + 47 * 3600 * 1000));
      assertEquals(early.vigilClosed, []);
      assertEquals(tg.seats(tgId), LIVE);

      const swept = await lifecycle(new Date(convertedAt + 49 * 3600 * 1000));
      assertEquals(swept.vigilClosed.map((v: Row) => v.email), [email]);
      assertEquals(tg.banned(tgId), LIVE);
      assertEquals(tg.seats(tgId), []);
      assertStringIncludes(mail.last(email)!.subject, "Pick your engine");
      assertStringIncludes(tg.dms(tgId).at(-1)!, "still waiting on your engine");
      const rerun = await lifecycle(new Date(convertedAt + 72 * 3600 * 1000));
      assertEquals(rerun.vigilClosed, []);
      assertEquals(tg.banned(tgId), LIVE);

      // The seat he paid for is still his. Picking reopens exactly one
      // channel, and the bot walks him back into it.
      const picked = await dashboard(email, { action: "complete_setup",
        profile: { firstName: "Pat", lastName: "Lee" }, selectedTicker: "AMD" });
      assertEquals(picked.allowedTickers, ["AMD"]);
      assertEquals(picked.entitlementStatus, "active");
      await botPost({ message: { text: "I picked", from: { id: tgId, username: "member" } } });
      assertStringIncludes(tg.lastText(), "AMD signals");
      assertStringIncludes(tg.lastText(), "0 of 1 in");
      tg.join("AMD", tgId);
      await tap(tgId, "ob:joined:AMD");
      assertStringIncludes(tg.lastText(), "1 of 1 in");
      assertEquals(tg.seats(tgId), ["AMD"]);
    });

    await t.step("Signum closes five at the webhook, Oculus closes nothing", async () => {
      reset();
      const signumEmail = "sid@example.com";
      const trial = await memberInAllEleven("Sid", signumEmail, 6161);
      const purchase = await pay(signumEmail, "full_bundle", 499500, "Sid Lee");
      assertEquals(purchase.json.fulfilled, true);
      const five = LIVE.filter((x) => !SIGNUM.includes(x));
      assertEquals(five, ["CRM", "SPCX", "GOOGL", "TSM", "AMD"]);
      assertEquals(tg.banned(6161), five);
      assertEquals(tg.seats(6161), LIVE.filter((x) => SIGNUM.includes(x)));
      const paid = supa.one("bcs_entitlements", "email", signumEmail)!;
      assertEquals([paid.plan, paid.trial_ends_at], ["bundle", null]);
      assertEquals(supa.one("bcs_trials", "email", signumEmail)?.converted_plan, "bundle");
      const note = mail.to(signumEmail).find((m) => m.subject.includes("Signum"))!;
      assertStringIncludes(note.text, "closed CRM, SPCX, GOOGL, TSM, AMD");
      assertStringIncludes(tg.dms(6161).at(-1)!, "closed CRM, SPCX, GOOGL, TSM, AMD");
      assertEquals((await dashboard(signumEmail)).allowedTickers, SIGNUM);
      const later = await lifecycle(new Date(Date.parse(trial.ends_at) + 23 * DAY));
      assertEquals([later.expired, later.vigilClosed], [[], []]);
      assertEquals(tg.banned(6161), five);

      reset();
      const oculusEmail = "olive@example.com";
      const oculusTrial = await memberInAllEleven("Olive", oculusEmail, 7171);
      const oculus = await pay(oculusEmail, "oculus", 799500, "Olive Lee");
      assertEquals(oculus.json.fulfilled, true);
      assertEquals(tg.banned(7171), []);
      assertEquals(tg.seats(7171), LIVE);
      const row = supa.one("bcs_entitlements", "email", oculusEmail)!;
      assertEquals([row.plan, row.product_key, row.trial_ends_at], ["full", "oculus", null]);
      assertStringIncludes(mail.to(oculusEmail).find((m) => m.subject.includes("Oculus"))!.text,
        "Nothing closes, nothing moves");
      assertStringIncludes(tg.dms(7171).at(-1)!, "Nothing closes");
      const oculusLater = await lifecycle(new Date(Date.parse(oculusTrial.ends_at) + 23 * DAY));
      assertEquals([oculusLater.expired, oculusLater.vigilClosed], [[], []]);
      assertEquals(tg.seats(7171), LIVE);
    });
  } finally {
    for (const { child } of Object.values(fns)) { child.kill(); await child.status; }
    await supa.close(); await tg.close(); await mail.close(); await stripe.close();
  }
});
