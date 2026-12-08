import { McpServer } from "npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "npm:@modelcontextprotocol/sdk@1.32.2/server/webStandardStreamableHttp.js";
import { z } from "npm:zod@4.6.7";

export const scope = "signals:read";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TICKER = /^[A-Z][A-Z0-9.-]{0,9}$/;
const KEY = /^bcs_mcp_[0-9a-f]{64}$/;
const hex = (data: Uint8Array) => [...data].map((n) => n.toString(16).padStart(2, "0")).join("");
export async function hashKey(key: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))));
}
export type Grant = { user_id: string; token_hash: string; scope: string; expires_at: string; revoked_at: string | null; alerts_opted_in_at?: string | null };
type Signal = Record<string, unknown>;
export interface Store {
  memberId(jwt: string): Promise<string | null>;
  tickers(userId: string): Promise<string[]>;
  grantByHash(hash: string): Promise<Grant | null>;
  grantByUser(userId: string): Promise<Grant | null>;
  save(grant: Grant): Promise<void>;
  revoke(userId: string, at: string): Promise<void>;
  setAlerts?(grant: Grant, enabledAt: string | null): Promise<void>;
  read(tickers: string[], options: { id?: string; limit: number }): Promise<Signal[]>;
}

const jsonHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { ...jsonHeaders, ...headers } });
}
export function active(grant: Grant | null, now: number) {
  return !!grant && grant.scope === scope && !grant.revoked_at && Date.parse(grant.expires_at) > now;
}

async function readJson(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new SyntaxError("Missing body");
  const decoder = new TextDecoder();
  let total = 0, body = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 8192) {
      void reader.cancel().catch(() => {});
      throw new RangeError("Body too large");
    }
    body += decoder.decode(value, { stream: true });
  }
  return JSON.parse(body + decoder.decode());
}

function reply(data: Record<string, unknown>) {
  return { structuredContent: data, content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

export function createTradeDeskMcp(options: {
  store: Store; enabled: boolean; pilots: ReadonlySet<string>; origins: ReadonlySet<string>;
  now?: () => number; alertUserId?: string;
}) {
  const { store, enabled, pilots, origins } = options;
  const now = options.now ?? Date.now;
  return async (req: Request) => {
    const manage = /\/trade-desk-mcp\/manage\/?$/.test(new URL(req.url).pathname);
    const origin = req.headers.get("origin");
    const cors: Record<string, string> = origin && origins.has(origin) ? {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    } : {};
    const respond = (value: unknown, status = 200) => json(value, status, cors);
    const badKey = () => json({ error: "Agent key missing, expired, or revoked." }, 401, {
      "WWW-Authenticate": 'Bearer realm="bcs-mcp"',
    });
    // The agent entry point is for API clients; only the management path is browser-enabled.
    if (origin && (!manage || !origins.has(origin))) return respond({ error: "Origin not allowed." }, 403);
    if (manage && req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return respond({ error: "Use POST." }, 405);
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
    try {
      if (manage) {
        const userId = token && !KEY.test(token) ? await store.memberId(token) : null;
        if (!userId) return respond({ error: "Sign in with BCS first." }, 401);
        const { action } = await readJson(req) ?? {};
        // An existing member can always revoke their key, even if the pilot or membership ends.
        if (action === "disconnect") {
          await store.revoke(userId, new Date(now()).toISOString());
          return respond({ connected: false });
        }
        if (!["status", "create", "alerts-on", "alerts-off"].includes(action)) return respond({ error: "Unknown action." }, 400);
        const available = enabled && pilots.has(userId) && (await store.tickers(userId)).length > 0;
        if (action !== "create") {
          const grant = await store.grantByUser(userId);
          const connected = active(grant, now());
          const alertsAvailable = available && connected && options.alertUserId === userId && !!store.setAlerts;
          if (action === "alerts-on" && !alertsAvailable) return respond({ error: "Alerts are not available." }, 403);
          if (action !== "status" && grant && store.setAlerts) {
            await store.setAlerts(grant, action === "alerts-on" ? (grant.alerts_opted_in_at ?? new Date(now()).toISOString()) : null);
          }
          return respond({ available, connected, expiresAt: grant?.expires_at ?? null,
            alertsAvailable, alertsEnabled: action === "alerts-on" || (action === "status" && !!grant?.alerts_opted_in_at) });
        }
        if (!available) return respond({ available: false }, 403);
        const key = "bcs_mcp_" + hex(crypto.getRandomValues(new Uint8Array(32)));
        const expiresAt = new Date(now() + 7 * 86400000).toISOString();
        await store.save({ user_id: userId, scope, expires_at: expiresAt, token_hash: await hashKey(key), revoked_at: null });
        return respond({ available: true, connected: true, expiresAt, key,
          alertsAvailable: options.alertUserId === userId && !!store.setAlerts, alertsEnabled: false }, 201);
      }

      if (!enabled || !KEY.test(token)) return badKey();
      const grant = await store.grantByHash(await hashKey(token));
      if (!grant || !active(grant, now()) || !pilots.has(grant.user_id)) return badKey();
      const tickers = [...new Set((await store.tickers(grant.user_id)).filter((t) => TICKER.test(t)))];
      if (!tickers.length) return badKey();
      const parsedBody = await readJson(req);
      const unavailable = () => ({ isError: true, content: [{ type: "text" as const, text: "Signal data unavailable." }] });
      const server = new McpServer({ name: "blue-chip-signals", version: "0.2.0" });
      const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
      server.registerTool("list_signals", {
        description: "List the latest BCS signals your key can read. Not executable orders.",
        inputSchema: { ticker: z.string().regex(TICKER).optional(), limit: z.number().int().min(1).max(20).optional() },
        annotations,
      }, async ({ ticker, limit }: {ticker?:string; limit?:number}) => {
        const allowed = ticker ? tickers.filter((item) => item === ticker) : tickers;
        try { return reply({ signals: allowed.length ? await store.read(allowed, { limit: limit ?? 10 }) : [] }); }
        catch { return unavailable(); }
      });
      server.registerTool("get_signal", {
        description: "Read one authorized BCS signal by ID. Not an executable order.",
        inputSchema: { signalId: z.string().regex(UUID) }, annotations,
      }, async ({ signalId }: {signalId:string}) => {
        try {
          const [signal] = await store.read(tickers, { id: signalId, limit: 1 });
          return signal ? reply({ signal }) : { isError: true, content: [{ type: "text" as const, text: "Signal unavailable." }] };
        } catch { return unavailable(); }
      });
      const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, sessionIdGenerator: undefined });
      await server.connect(transport);
      try {
        const response = await transport.handleRequest(req, { parsedBody });
        return new Response(response.body, {
          status: response.status, headers: new Headers([...response.headers, ...Object.entries(jsonHeaders)]),
        });
      } finally {
        await server.close();
      }
    } catch (error) {
      if (error instanceof SyntaxError) return respond({ error: "Invalid JSON." }, 400);
      if (error instanceof RangeError) return respond({ error: "Request too large." }, 413);
      return respond({ error: "BCS agent access is unavailable. Try again later." }, 503);
    }
  };
}
