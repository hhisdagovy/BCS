// Configuration comes only from the operator, never an agent or a member.
export type Target = { userId: string; url: URL; signingSecret: string; dispatchToken: string };
export type Alert = {
  event_id: string; user_id: string; signal_id: string; stock: string;
  opted_in_at: string; created_at: string; attempts: number;
};

export function alertTarget(userId: string, address: string, signingSecret: string, dispatchToken: string): Target | null {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(userId) ||
      signingSecret.length < 32 || dispatchToken.length < 32 || signingSecret === dispatchToken) return null;
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash || url.search ||
        !/^[a-z][a-z\d.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
        /\.(localhost|local|internal|test|invalid)$/i.test(url.hostname)) return null;
    return { userId, url, signingSecret, dispatchToken };
  } catch { return null; }
}

export function dispatchAuthorized(header: string | null, token: string): boolean {
  const expected = "Bearer " + token;
  if (!header || header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ header.charCodeAt(i);
  return diff === 0;
}

export function canDeliverAlert(alert: Alert, currentOptIn: string | null, tickers: string[], now = Date.now()) {
  const age = now - Date.parse(alert.created_at);
  return !!currentOptIn && currentOptIn === alert.opted_in_at &&
    tickers.includes(alert.stock) && age >= 0 && age < 15 * 60_000;
}

async function signature(secret: string, message: string) {
  const encode = (s: string) => new TextEncoder().encode(s);
  const key = await crypto.subtle.importKey("raw", encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, encode(message))),
    (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sendSignalAlert(target: Target, alert: Alert, send: (url: URL, request: RequestInit) => Promise<Response> = fetch, now = Date.now()) {
  if (alert.user_id !== target.userId) return false;
  const timestamp = String(Math.floor(now / 1000));
  const body = JSON.stringify({
    type: "bcs.signal.created", eventId: alert.event_id, signalId: alert.signal_id, ticker: alert.stock,
  });
  try {
    const response = await send(target.url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(3500), body,
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": alert.event_id,
        "X-BCS-Timestamp": timestamp,
        "X-BCS-Signature": "v1=" + await signature(target.signingSecret, timestamp + "." + body),
      },
    });
    await response.body?.cancel().catch(() => {});
    return response.ok;
  } catch { return false; }
}
