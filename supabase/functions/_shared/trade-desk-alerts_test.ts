import { assertEquals } from "jsr:@std/assert@1";
import { createHmac } from "node:crypto";
import { alertTarget, canDeliverAlert, dispatchAuthorized, sendSignalAlert } from "./trade-desk-alerts.ts";

const now = Date.parse("2026-12-08T13:00:00Z");
const uid = "10000000-0000-4000-8000-000000000001";
const signing = "signing-test".repeat(5);
const dispatch = "dispatch-test".repeat(5);
const target = alertTarget(uid, "https://relay.example.com/bcs", signing, dispatch)!;
const event = { event_id: "delivery-id", user_id: uid, signal_id: "signal-id",
  stock: "SPY", opted_in_at: "yesterday", created_at: new Date(now - 1000).toISOString(), attempts: 1 };

Deno.test("dispatch only accepts the dedicated operator token and configured HTTPS relay", () => {
  assertEquals(dispatchAuthorized("Bearer " + dispatch, target.dispatchToken), true);
  assertEquals(dispatchAuthorized("Bearer " + signing, target.dispatchToken), false);
  for (const url of ["http://relay.example.com", "https://127.0.0.1/", "https://user@relay.example.com/", "https://relay.example.com/?secret=x", "https://relay.internal"])
    assertEquals(alertTarget(uid, url, signing, dispatch), null);
  assertEquals(alertTarget(uid, "https://relay.example.com", signing, signing), null);
});

Deno.test("delivery rechecks opt-in generation, ticker entitlement, and freshness", () => {
  assertEquals(canDeliverAlert(event, "yesterday", ["SPY"], now), true);
  assertEquals(canDeliverAlert(event, null, ["SPY"], now), false);
  assertEquals(canDeliverAlert(event, "later", ["SPY"], now), false);
  assertEquals(canDeliverAlert(event, "yesterday", ["NVDA"], now), false);
  assertEquals(canDeliverAlert(event, "yesterday", ["SPY"], now + 15 * 60_000), false);
});

Deno.test("signed delivery contains no key, recipient identity, or order; retries reuse the event ID", async () => {
  let tries = 0;
  const send: Parameters<typeof sendSignalAlert>[2] = async (url, request) => {
    assertEquals(String(url), "https://relay.example.com/bcs");
    assertEquals(request?.redirect, "error");
    const headers = new Headers(request?.headers);
    assertEquals(headers.get("authorization"), null);
    assertEquals(headers.get("idempotency-key"), "delivery-id");
    const body = String(request?.body);
    assertEquals(JSON.parse(body), { type: "bcs.signal.created", eventId: "delivery-id", signalId: "signal-id", ticker: "SPY" });
    const expected = createHmac("sha256", signing).update(headers.get("x-bcs-timestamp") + "." + body).digest("hex");
    assertEquals(headers.get("x-bcs-signature"), "v1=" + expected);
    return new Response(null, { status: ++tries === 1 ? 503 : 204 });
  };
  assertEquals(await sendSignalAlert(target, event, send, now), false);
  assertEquals(await sendSignalAlert(target, event, send, now + 60000), true);
  assertEquals(await sendSignalAlert(target, { ...event, user_id: "not the recipient" }, send, now), false);
  assertEquals(tries, 2);
});
