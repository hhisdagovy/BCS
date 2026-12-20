/**
 * Integration tests for the two Stripe webhook Edge Functions.
 *
 * Each function is spawned as a real `deno run` child process (the exact code
 * that ships) with SUPABASE_URL pointed at an in-test mock PostgREST server.
 * Webhook payloads are signed with Stripe's real signature scheme
 * (t=<ts>,v1=HMAC-SHA256(secret, "<ts>.<body>")), so
 * stripe.webhooks.constructEventAsync runs its genuine verification path.
 *
 * stripe-lifecycle is covered end-to-end (revoke, reactivate, defer, ignore).
 * stripe-checkout-fulfillment is covered through signature verification and
 * the idempotency (duplicate event) path, including the async payment
 * events; the happy fulfillment path calls live api.stripe.com
 * (sessions.retrieve) and stays out of scope here. The payment gate and the
 * downgrade guard themselves are pure and live in _shared/checkout_test.ts.
 * create-checkout-session is covered through everything that happens
 * before Stripe would hear about it: origin, validation, and the
 * fail-closed secret check.
 *
 * Run: deno test --allow-net --allow-env --allow-run --allow-read supabase/functions/tests/
 */

import { assertEquals, assertStringIncludes } from "jsr:@std/assert";

// Grab a free port for the function under test (its Deno.serve is redirected
// there by serve_shim.ts, so a busy local port 8000 never interferes).
const FUNC_PORT = (() => {
  const l = Deno.listen({ port: 0 });
  const p = (l.addr as Deno.NetAddr).port;
  l.close();
  return p;
})();
const LIFECYCLE_SECRET = "whsec_lifecycle_test_secret";
const CHECKOUT_SECRET = "whsec_checkout_test_secret";

// ---------- Stripe signature helper ----------

async function stripeSignature(
  payload: string,
  secret: string,
  timestamp = Math.floor(Date.now() / 1000),
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${payload}`),
  );
  const v1 = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=${v1}`;
}

// ---------- Mock PostgREST (Supabase REST) server ----------

interface RecordedRequest {
  method: string;
  path: string;
  search: URLSearchParams;
  body: unknown;
}

class MockSupabase {
  requests: RecordedRequest[] = [];
  /** table -> row returned for single-object (maybeSingle) GETs; null = no row */
  singleRows: Record<string, Record<string, unknown> | null> = {};
  /** table -> rows returned for list GETs */
  listRows: Record<string, Array<Record<string, unknown>>> = {};
  server: Deno.HttpServer;
  port: number;

  constructor() {
    this.server = Deno.serve({ port: 0, onListen: () => {} }, (req) => this.handle(req));
    this.port = (this.server.addr as Deno.NetAddr).port;
  }

  reset() {
    this.requests = [];
    this.singleRows = {};
    this.listRows = {};
  }

  private async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const table = url.pathname.replace("/rest/v1/", "");
    let body: unknown = null;
    const text = await req.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    this.requests.push({ method: req.method, path: table, search: url.searchParams, body });

    const wantsSingleObject = (req.headers.get("accept") ?? "").includes("pgrst.object");

    if (req.method === "GET") {
      const row = this.singleRows[table] ?? null;
      if (wantsSingleObject) {
        if (row) return Response.json(row);
        // PostgREST zero-rows response for a single-object request;
        // supabase-js maybeSingle() maps this to data:null, error:null.
        return Response.json(
          { code: "PGRST116", message: "JSON object requested, no rows returned", details: null, hint: null },
          { status: 406 },
        );
      }
      // Plain-array Accept: newer postgrest-js maybeSingle() fetches rows and
      // unwraps [0] itself, so serve the single row as a one-element list.
      if (row) return Response.json([row]);
      return Response.json(this.listRows[table] ?? []);
    }

    if (req.method === "PATCH") return new Response(null, { status: 204 });
    if (req.method === "POST") return new Response(null, { status: 201 });
    return Response.json({ error: "unexpected method" }, { status: 500 });
  }

  patches(table: string): RecordedRequest[] {
    return this.requests.filter((r) => r.method === "PATCH" && r.path === table);
  }

  async close() {
    await this.server.shutdown();
  }
}

// ---------- Function process management ----------

async function startFunction(
  dir: string,
  env: Record<string, string>,
): Promise<Deno.ChildProcess> {
  const here = new URL(".", import.meta.url);
  const cmd = new Deno.Command(Deno.execPath(), {
    args: [
      "run",
      // Resolve npm:stripe / npm:@supabase/supabase-js from Deno's own cache;
      // the repo-root package.json would otherwise force node_modules lookup.
      "--node-modules-dir=none",
      "--allow-net",
      "--allow-env",
      "--allow-read",
      new URL("serve_shim.ts", here).pathname,
      new URL(`../${dir}/index.ts`, here).href,
    ],
    env: { ...env, TEST_FUNC_PORT: String(FUNC_PORT) },
    stdout: "inherit",
    stderr: "inherit",
  });
  const child = cmd.spawn();

  // Wait until the function answers (OPTIONS is handled first in both).
  for (let i = 0; i < 150; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try {
      const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`, { method: "OPTIONS" });
      await res.body?.cancel();
      if (res.ok) return child;
    } catch {
      // not listening yet
    }
  }
  try {
    child.kill();
  } catch { /* already dead */ }
  throw new Error(`Function ${dir} did not start listening on :${FUNC_PORT}`);
}

async function stopFunction(child: Deno.ChildProcess) {
  try {
    child.kill();
  } catch { /* already dead */ }
  await child.status;
}

async function post(body: string, signature: string): Promise<{ status: number; json: any }> {
  const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": signature },
    body,
  });
  return { status: res.status, json: await res.json() };
}

function event(type: string, object: Record<string, unknown>, id = `evt_${crypto.randomUUID().slice(0, 8)}`) {
  return JSON.stringify({
    id,
    object: "event",
    api_version: "2024-06-20",
    type,
    data: { object },
  });
}

const ACTIVE_ENTITLEMENT = {
  id: "ent_1",
  user_id: "user_1",
  email: "member@example.com",
  plan: "bundle",
  entitlement_status: "active",
  stripe_customer_id: "cus_123",
  stripe_subscription_id: "sub_123",
};

// ---------- stripe-lifecycle suite ----------

Deno.test("stripe-lifecycle webhook integration", async (t) => {
  const mock = new MockSupabase();
  const child = await startFunction("stripe-lifecycle", {
    SUPABASE_URL: `http://127.0.0.1:${mock.port}`,
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
    STRIPE_SECRET_KEY: "sk_test_dummy",
    STRIPE_LIFECYCLE_WEBHOOK_SECRET: LIFECYCLE_SECRET,
  });

  try {
    await t.step("rejects a missing signature header", async () => {
      const { status, json } = await post(event("customer.subscription.deleted", {}), "");
      assertEquals(status, 400);
      assertStringIncludes(json.error, "Signature verification failed");
    });

    await t.step("rejects a payload signed with the wrong secret", async () => {
      const body = event("customer.subscription.deleted", { id: "sub_123", customer: "cus_123" });
      const { status } = await post(body, await stripeSignature(body, "whsec_wrong_secret"));
      assertEquals(status, 400);
    });

    await t.step("rejects a stale timestamp (replay protection)", async () => {
      const body = event("customer.subscription.deleted", { id: "sub_123", customer: "cus_123" });
      const stale = Math.floor(Date.now() / 1000) - 3600;
      const { status } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET, stale));
      assertEquals(status, 400);
    });

    await t.step("rejects non-POST methods", async () => {
      const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`);
      assertEquals(res.status, 405);
      await res.body?.cancel();
    });

    await t.step("subscription.deleted revokes an active entitlement", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT };
      const body = event("customer.subscription.deleted", { id: "sub_123", customer: "cus_123" });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.revoked, true);

      const patches = mock.patches("bcs_entitlements");
      assertEquals(patches.length, 1);
      const update = patches[0].body as Record<string, unknown>;
      assertEquals(update.entitlement_status, "revoked");
      assertEquals(update.revocation_reason, "subscription_canceled");
      assertEquals(patches[0].search.get("id"), "eq.ent_1");
    });

    await t.step("subscription.deleted on an already-revoked entitlement is a no-op", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT, entitlement_status: "revoked" };
      const body = event("customer.subscription.deleted", { id: "sub_123", customer: "cus_123" });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.alreadyRevoked, true);
      assertEquals(mock.patches("bcs_entitlements").length, 0);
    });

    await t.step("subscription.deleted with no matching member reports and does not write", async () => {
      mock.reset();
      const body = event("customer.subscription.deleted", { id: "sub_unknown", customer: "cus_unknown" });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.revoked, false);
      assertEquals(mock.patches("bcs_entitlements").length, 0);
    });

    await t.step("subscription.updated back to active reactivates a revoked entitlement", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT, entitlement_status: "revoked" };
      const body = event("customer.subscription.updated", {
        id: "sub_123",
        customer: "cus_123",
        status: "active",
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.reactivated, true);

      const patches = mock.patches("bcs_entitlements");
      assertEquals(patches.length, 1);
      const update = patches[0].body as Record<string, unknown>;
      assertEquals(update.entitlement_status, "active");
      assertEquals(update.revoked_at, null);
      assertEquals(update.revocation_reason, null);
    });

    await t.step("subscription.updated to unpaid revokes", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT };
      const body = event("customer.subscription.updated", {
        id: "sub_123",
        customer: "cus_123",
        status: "unpaid",
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.revoked, true);
      const update = mock.patches("bcs_entitlements")[0].body as Record<string, unknown>;
      assertEquals(update.revocation_reason, "subscription_unpaid");
    });

    await t.step("subscription.updated to past_due is ignored (grace period)", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT };
      const body = event("customer.subscription.updated", {
        id: "sub_123",
        customer: "cus_123",
        status: "past_due",
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.ignored, true);
      assertEquals(mock.patches("bcs_entitlements").length, 0);
    });

    await t.step("invoice.payment_failed defers while Stripe retries remain", async () => {
      mock.reset();
      const body = event("invoice.payment_failed", {
        customer: "cus_123",
        next_payment_attempt: Math.floor(Date.now() / 1000) + 86400,
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.deferred, "retry pending");
      assertEquals(mock.requests.length, 0); // deferred before any DB lookup
    });

    await t.step("invoice.payment_failed after final retry revokes", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT };
      const body = event("invoice.payment_failed", {
        customer: "cus_123",
        subscription: "sub_123",
        customer_email: "member@example.com",
        next_payment_attempt: null,
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.revoked, true);
      const update = mock.patches("bcs_entitlements")[0].body as Record<string, unknown>;
      assertEquals(update.revocation_reason, "payment_failed_final");
    });

    await t.step("charge.refunded partial refund keeps access", async () => {
      mock.reset();
      const body = event("charge.refunded", {
        customer: "cus_123",
        payment_intent: "pi_123",
        amount: 5000,
        amount_refunded: 2500,
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.partial, true);
      assertEquals(mock.requests.length, 0);
    });

    await t.step("charge.refunded full refund revokes", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT };
      const body = event("charge.refunded", {
        customer: "cus_123",
        payment_intent: "pi_123",
        amount: 5000,
        amount_refunded: 5000,
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.revoked, true);
      const update = mock.patches("bcs_entitlements")[0].body as Record<string, unknown>;
      assertEquals(update.revocation_reason, "refunded");
    });

    await t.step("refunding an old Signum charge leaves a later Oculus standing", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT, plan: "full", plan_key: "full", product_key: "oculus" };
      mock.singleRows["bcs_orders"] = { plan_key: "bundle", product_key: "full_bundle", checkout_session_id: "cs_old_signum" };
      const body = event("charge.refunded", {
        customer: "cus_123",
        payment_intent: "pi_old_signum",
        amount: 499500,
        amount_refunded: 499500,
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.superseded, true);
      // No revoke, no kick loop: the entitlement isn't touched at all.
      assertEquals(mock.patches("bcs_entitlements").length, 0);
    });

    await t.step("refunding Oculus itself still revokes", async () => {
      mock.reset();
      mock.singleRows["bcs_entitlements"] = { ...ACTIVE_ENTITLEMENT, plan: "full", plan_key: "full", product_key: "oculus" };
      mock.singleRows["bcs_orders"] = { plan_key: "full", product_key: "oculus", checkout_session_id: "cs_oculus" };
      const body = event("charge.refunded", {
        customer: "cus_123",
        payment_intent: "pi_oculus",
        amount: 799500,
        amount_refunded: 799500,
      });
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.revoked, true);
      assertEquals(mock.patches("bcs_entitlements").length, 1);
    });

    await t.step("unhandled event types are acknowledged and ignored", async () => {
      mock.reset();
      const body = event("invoice.paid", {});
      const { status, json } = await post(body, await stripeSignature(body, LIFECYCLE_SECRET));
      assertEquals(status, 200);
      assertEquals(json.ignored, true);
      assertEquals(mock.requests.length, 0);
    });
  } finally {
    await stopFunction(child);
    await mock.close();
  }
});

// ---------- stripe-checkout-fulfillment suite ----------

Deno.test("stripe-checkout-fulfillment webhook integration", async (t) => {
  const mock = new MockSupabase();
  const child = await startFunction("stripe-checkout-fulfillment", {
    SUPABASE_URL: `http://127.0.0.1:${mock.port}`,
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
    STRIPE_SECRET_KEY: "sk_test_dummy",
    STRIPE_WEBHOOK_SECRET: CHECKOUT_SECRET,
    APP_LOGIN_URL: "https://bluechipsignals.online/login.html",
    FULFILLMENT_FROM_EMAIL: "support@bcs.ad",
  });

  try {
    await t.step("rejects an unsigned payload with 400 and zero DB writes", async () => {
      mock.reset();
      const { status, json } = await post(event("checkout.session.completed", { id: "cs_1" }), "");
      assertEquals(status, 400);
      assertStringIncludes(String(json.error ?? ""), "Signature verification failed");
      // An unverified payload must never touch the database.
      assertEquals(mock.requests.length, 0);
    });

    await t.step("rejects a payload signed with the wrong secret", async () => {
      mock.reset();
      const body = event("checkout.session.completed", { id: "cs_1" });
      const { status, json } = await post(body, await stripeSignature(body, "whsec_wrong"));
      assertEquals(status, 400);
      assertStringIncludes(String(json.error ?? ""), "Signature verification failed");
      assertEquals(mock.requests.length, 0);
    });

    await t.step("accepts a correctly signed non-checkout event and ignores it", async () => {
      const body = event("payment_intent.succeeded", { id: "pi_1" });
      const { status, json } = await post(body, await stripeSignature(body, CHECKOUT_SECRET));
      assertEquals(status, 200);
      assertEquals(json.ignored, true);
      assertEquals(json.received, true);
    });

    await t.step("replays of an already-fulfilled event short-circuit as duplicates", async () => {
      mock.reset();
      mock.singleRows["bcs_provisioning_events"] = { id: "pe_1", stripe_event_id: "evt_dup1" };
      const body = event("checkout.session.completed", { id: "cs_dup" }, "evt_dup1");
      const { status, json } = await post(body, await stripeSignature(body, CHECKOUT_SECRET));
      assertEquals(status, 200);
      assertEquals(json.duplicate, true);
      // Idempotency must be decided before any order/entitlement write.
      assertEquals(mock.patches("bcs_entitlements").length, 0);
      assertEquals(
        mock.requests.filter((r) => r.method === "POST" && r.path === "bcs_orders").length,
        0,
      );
    });

    await t.step("async payment events are fulfillment events, not ignored", async () => {
      // A duplicate row proves the type got past the ignore check and into
      // the idempotency path, without needing live api.stripe.com.
      for (const type of ["checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed"]) {
        mock.reset();
        mock.singleRows["bcs_provisioning_events"] = { id: "pe_2", stripe_event_id: "evt_async" };
        const body = event(type, { id: "cs_async" }, "evt_async");
        const { status, json } = await post(body, await stripeSignature(body, CHECKOUT_SECRET));
        assertEquals(status, 200, type);
        assertEquals(json.duplicate, true, type);
        assertEquals(json.ignored, undefined, type);
      }
    });

    await t.step("rejects non-POST methods", async () => {
      const res = await fetch(`http://127.0.0.1:${FUNC_PORT}/`);
      assertEquals(res.status, 405);
      await res.body?.cancel();
    });
  } finally {
    await stopFunction(child);
    await mock.close();
  }
});

// ---------- create-checkout-session suite ----------

Deno.test("create-checkout-session refuses everything it should, before Stripe", async (t) => {
  const child = await startFunction("create-checkout-session", {
    // Keys present, prices empty on purpose: the fail-closed path is the
    // one under test, each plan names its own missing price secret, and
    // no test here may reach api.stripe.com.
    STRIPE_SECRET_KEY: "sk_test_dummy_never_called",
    STRIPE_PUBLISHABLE_KEY: "pk_test_dummy",
    STRIPE_PRICE_SINGLE_CHANNEL: "",
    STRIPE_PRICE_FULL_BUNDLE: "",
    STRIPE_PRICE_OCULUS: "",
  });
  const base = `http://127.0.0.1:${FUNC_PORT}/`;
  const postJson = async (body: unknown, origin = "https://bcs.ad") => {
    const res = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json(), headers: res.headers };
  };

  try {
    await t.step("preflight answers the site and local previews", async () => {
      for (const origin of ["https://bcs.ad", "http://127.0.0.1:8123"]) {
        const res = await fetch(base, { method: "OPTIONS", headers: { origin } });
        assertEquals(res.status, 204, origin);
        assertEquals(res.headers.get("access-control-allow-origin"), origin);
        await res.body?.cancel();
      }
    });

    await t.step("a browser on another site gets refused", async () => {
      const { status } = await postJson({ plan: "single", terms_accepted: true }, "https://evil.example");
      assertEquals(status, 403);
    });

    await t.step("prices, metadata, and missing terms never start checkout", async () => {
      for (
        const body of [
          { plan: "single", terms_accepted: true, price: "price_1" },
          { plan: "single", terms_accepted: true, metadata: { product_key: "full_bundle" } },
          { plan: "single" },
          { plan: "oculus", terms_accepted: true, price: "price_1" },
          { plan: "oculus" },
          // full_bundle already means Signum, and "full" is a stored row
          // value, not something a browser may buy.
          { plan: "full", terms_accepted: true },
          { plan: "full_bundle", terms_accepted: true },
        ]
      ) {
        const { status } = await postJson(body);
        assertEquals(status, 400, JSON.stringify(body));
      }
      const res = await fetch(base, {
        method: "POST",
        headers: { "content-type": "text/plain", origin: "https://bcs.ad" },
        body: "plan=single",
      });
      assertEquals(res.status, 415);
      await res.body?.cancel();
    });

    await t.step("a valid request with no price secret fails closed, naming it", async () => {
      const { status, json } = await postJson({ plan: "bundle", terms_accepted: true });
      assertEquals(status, 503);
      assertEquals(json.missing_secret, "STRIPE_PRICE_FULL_BUNDLE");
      // Oculus gets past validation now and stops at its own price secret,
      // before Stripe hears anything. That 503 is the deploy order talking:
      // the secret lands before the function does.
      const oculus = await postJson({ plan: "oculus", terms_accepted: true });
      assertEquals(oculus.status, 503);
      assertEquals(oculus.json.missing_secret, "STRIPE_PRICE_OCULUS");
      // Name only. Nothing that looks like a value rides along.
      assertEquals(Object.keys(json).sort(), ["error", "missing_secret"]);
    });

    await t.step("session status leaks nothing about unknown ids", async () => {
      for (const id of ["", "pi_12345678", "cs_"]) {
        const res = await fetch(`${base}?session_id=${id}`, { headers: { origin: "https://bcs.ad" } });
        assertEquals(res.status, 404, id);
        await res.body?.cancel();
      }
      const res = await fetch(base, { method: "PUT", headers: { origin: "https://bcs.ad" } });
      assertEquals(res.status, 405);
      await res.body?.cancel();
    });
  } finally {
    await stopFunction(child);
  }
});
