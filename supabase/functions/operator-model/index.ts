// operator-model — cross-surface gateway to the Operator Model (the user's tendencies).
//
// THE FOUNDATION for learning about the user on every surface: Claude Code, Claude chat,
// cowork, and Codex all call this one endpoint instead of each keeping a private memory.
// Supabase (public.operator_signals) is the source of truth; this function is the
// constrained door external surfaces use so they never need the service-role key.
//
// MANUAL DEPLOY ONLY (CLAUDE.md Rule 11):
//   supabase functions deploy operator-model
// Required secrets (set in Supabase, never in source):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  — internal DB access
//   OPERATOR_API_KEY                          — the bearer token external callers present
//
// API (POST JSON, or GET for ?action=get):
//   { "action": "get" }
//       -> { signals: [...], predictions: ["[status] tendency", ...] }
//   { "action": "log", "signal": {
//       id, tendency, evidence?, surface?, outcome?('hit'|'refute'), confidence?, tags?[] } }
//       -> { signal: {...} }
//
// Auth: header  Authorization: Bearer <OPERATOR_API_KEY>

import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, prefer",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function mergeCors(headers: HeadersInit = {}): Record<string, string> {
  const base = { ...corsHeaders };
  if (headers && typeof headers === "object" && !Array.isArray(headers)) {
    for (const [k, v] of Object.entries(headers as Record<string, string>)) {
      base[k] = v;
    }
  }
  return base;
}

function requireEnv(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing required env ${name}`);
  return v;
}

function getAdmin() {
  return createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: mergeCors({ "Content-Type": "application/json" }),
  });
}

// Constant-time-ish bearer check against the dedicated operator key.
function authorized(req: Request): boolean {
  const expected = Deno.env.get("OPERATOR_API_KEY");
  if (!expected) return false; // fail CLOSED if the key is not configured
  const header = req.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  return token.length > 0 && token === expected;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (!authorized(req)) {
    return json({ error: "unauthorized" }, 401);
  }

  // Resolve the action from query (GET) or body (POST).
  const url = new URL(req.url);
  let action = url.searchParams.get("action") || "";
  let signal: Record<string, unknown> = {};
  if (req.method === "POST") {
    try {
      const body = await req.json();
      action = body.action || action;
      signal = body.signal || {};
    } catch {
      return json({ error: "invalid JSON body" }, 400);
    }
  }

  const supabase = getAdmin();

  if (action === "get") {
    const { data, error } = await supabase
      .from("operator_signals")
      .select("*")
      .order("tier", { ascending: true })
      .order("updated", { ascending: false });
    if (error) return json({ error: error.message }, 500);
    const predictions = (data ?? []).map(
      (s) => `[${s.status}] ${s.tendency}`,
    );
    return json({ signals: data ?? [], predictions });
  }

  if (action === "log") {
    const id = String(signal.id || "").trim();
    const tendency = String(signal.tendency || "").trim();
    if (!id || !tendency) {
      return json({ error: "id and tendency are required" }, 400);
    }
    const { data, error } = await supabase.rpc("operator_log_signal", {
      p_id: id,
      p_tendency: tendency,
      p_evidence: signal.evidence ?? null,
      p_surface: signal.surface ?? "unknown",
      p_outcome: signal.outcome ?? null,
      p_confidence: signal.confidence ?? "medium",
      p_tags: Array.isArray(signal.tags) ? signal.tags : [],
    });
    if (error) return json({ error: error.message }, 500);
    return json({ signal: data });
  }

  return json({ error: "unknown action; use 'get' or 'log'" }, 400);
});
