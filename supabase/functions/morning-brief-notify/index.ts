// morning-brief-notify — Founder-facing BCS Briefing mailer (pre + post market).
// Sends the BCS Briefing, a plain-English connections breakdown (from the Daily
// Thought Web graph), and signal activity in one branded email. Mirrors
// hygiene-notify: Resend (RESEND_API_KEY), service-role auth, no user auth.
// Called by the bcs-morning-brief-ingest (pre) and bcs-post-market-brief (post)
// scheduled tasks AFTER the brief is ingested, so all data is in the DB for `date`.
//
// briefing_type "pre"  → subject "BCS Pre Market (MM/DD/YY)", 24h Algo activity.
// briefing_type "post" → subject "BCS Post Market (MM/DD/YY)", the day's alerts +
//                        how they translated (TP hits / stops / still open).
//
// Payload: { "briefing_date": "YYYY-MM-DD", "briefing_type": "pre" | "post" }
//          (date defaults to today UTC; type defaults to "pre")
//
// From: MORNING_BRIEF_FROM_EMAIL || FULFILLMENT_FROM_EMAIL || support@bluechipsignals.online
// To:   MORNING_BRIEF_NOTIFY_EMAIL || hamzahanifi20@gmail.com

import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const BCS_TICKERS = ["AAPL", "AMZN", "META", "NVDA", "SPY", "TSLA"];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function getFromEmail(): string {
  return (
    Deno.env.get("MORNING_BRIEF_FROM_EMAIL") ||
    Deno.env.get("FULFILLMENT_FROM_EMAIL") ||
    "support@bluechipsignals.online"
  );
}

// Decode a JWT's `role` claim from its payload segment. The gateway has already
// verified the signature (verify_jwt = true), so we only read the claim here.
function decodeJwtRole(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/")
      .padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const claims = JSON.parse(atob(b64)) as { role?: unknown };
    return typeof claims.role === "string" ? claims.role : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  // Service-role-only. verify_jwt = true (config.toml) makes the platform gateway
  // validate the JWT signature before we run, so a forged token never reaches here.
  // We then require the service_role claim — member/anon JWTs are rejected. This
  // is stable across the legacy-JWT → sb_secret API-key migration, unlike string-
  // comparing the bearer to SUPABASE_SERVICE_ROLE_KEY (whose injected format varies).
  const callerKey = (req.headers.get("Authorization") ?? "").replace("Bearer ", "").trim();
  if (decodeJwtRole(callerKey) !== "service_role") {
    return jsonResponse({ error: "Forbidden." }, 403);
  }

  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) return jsonResponse({ error: "RESEND_API_KEY not configured." }, 500);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: "Supabase env not configured." }, 500);
    }

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    const dateStr = String(body?.briefing_date ?? new Date().toISOString().slice(0, 10)).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return jsonResponse({ error: "briefing_date must be YYYY-MM-DD." }, 400);
    }
    // Edition: "pre" (pre-market, default) or "post" (post-market). Post-market
    // leads with the day's alerts and how they translated, not the 24h tape.
    const briefingType = String(body?.briefing_type ?? "pre").trim().toLowerCase() === "post"
      ? "post"
      : "pre";

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1) The brief itself
    const { data: briefing } = await supabase
      .from("briefings")
      .select("title, raw_text")
      .eq("briefing_date", dateStr)
      .maybeSingle();

    if (!briefing) {
      return jsonResponse({ error: `No briefing found for ${dateStr}.` }, 404);
    }

    // 2) The connections graph for the day
    const { data: snapshot } = await supabase
      .from("daily_snapshots")
      .select("graph_json, top_themes")
      .eq("snapshot_date", dateStr)
      .maybeSingle();

    const graph = (snapshot?.graph_json ?? {}) as { nodes?: GraphNode[]; edges?: GraphEdge[] };
    const themes = (snapshot?.top_themes ?? []) as Theme[];
    const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    const edges = Array.isArray(graph.edges) ? graph.edges : [];

    // 3) Live Algo signal activity
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: recent24h } = await supabase
      .from("bcs_signals")
      .select("stock, contract_type, signal_title, status, created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false });
    // "Open" is defined by status, NOT closed_at — the closed_at backfill is
    // incomplete on historical rows, so closed_at IS NULL would sweep up
    // hundreds of already-Closed signals. status is authoritative.
    const { data: openSignals } = await supabase
      .from("bcs_signals")
      .select("stock, contract_type, signal_title, status, created_at")
      .not("status", "ilike", "closed")
      .order("created_at", { ascending: false })
      .limit(20);

    // Post-market only: the alerts taken THIS market day + how they translated.
    // Market day boundary is ET; June is EDT (UTC-04:00). Approximate across the
    // year — the brief runs same-day after the close, so this captures today.
    let todayAlerts: SignalRow[] = [];
    if (briefingType === "post") {
      const dayStartEt = `${dateStr}T00:00:00-04:00`;
      const { data: taken } = await supabase
        .from("bcs_signals")
        .select("stock, contract_type, signal_title, status, tp1_hit, tp2_hit, exit_reason, premium, created_at, closed_at")
        .gte("created_at", dayStartEt)
        .order("created_at", { ascending: false });
      todayAlerts = (taken ?? []) as SignalRow[];
    }

    const params: EmailParams = {
      briefingType,
      dateStr,
      title: String(briefing.title ?? `BCS Briefing — ${dateStr}`),
      rawText: String(briefing.raw_text ?? ""),
      nodes,
      edges,
      themes,
      recent24h: (recent24h ?? []) as SignalRow[],
      openSignals: (openSignals ?? []) as SignalRow[],
      todayAlerts,
    };

    const toEmail = Deno.env.get("MORNING_BRIEF_NOTIFY_EMAIL") || "hamzahanifi20@gmail.com";
    const [yy, mm, dd] = dateStr.split("-");
    const dateLabel = `${mm}/${dd}/${yy.slice(2)}`;
    const subject = briefingType === "post"
      ? `BCS Post Market (${dateLabel})`
      : `BCS Pre Market (${dateLabel})`;

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: getFromEmail(),
        to: [toEmail],
        subject,
        text: buildTextBody(params),
        html: buildHtmlBody(params),
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Resend error ${response.status}: ${errText}`);
    }

    return jsonResponse({
      ok: true,
      briefing_type: briefingType,
      sent_to: toEmail,
      subject,
      nodes: nodes.length,
      edges: edges.length,
      themes: themes.length,
      signals_24h: params.recent24h.length,
      open_positions: params.openSignals.length,
      alerts_today: params.todayAlerts.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[morning-brief-notify]", message);
    return jsonResponse({ error: message }, 500);
  }
});

// ─── Types ──────────────────────────────────────────────────────────────────

type GraphNode = { id?: string; label?: string; ticker?: string; importance?: number };
type GraphEdge = {
  sourceNodeId?: string;
  targetNodeId?: string;
  relationshipType?: string;
  summary?: string;
  strength?: number;
  confidence?: number;
  sentiment?: string;
};
type Theme = { label?: string; score?: number; summary?: string };
type SignalRow = {
  stock?: string;
  contract_type?: string;
  signal_title?: string;
  status?: string;
  tp1_hit?: boolean;
  tp2_hit?: boolean;
  exit_reason?: string;
  premium?: number;
  created_at?: string;
  closed_at?: string;
};
type EmailParams = {
  briefingType: "pre" | "post";
  dateStr: string;
  title: string;
  rawText: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  themes: Theme[];
  recent24h: SignalRow[];
  openSignals: SignalRow[];
  todayAlerts: SignalRow[];
};

// ─── Connections summary (shared by text + html) ──────────────────────────────

// Rank edges by strength × confidence so the email leads with the strongest links.
function topEdges(p: EmailParams, n: number): Array<{ from: string; rel: string; to: string; summary: string; sentiment: string }> {
  const labelById = new Map<string, string>();
  for (const node of p.nodes) {
    if (node.id) labelById.set(node.id, node.label || node.ticker || "—");
  }
  return [...p.edges]
    .sort((a, b) => ((b.strength ?? 1) * (b.confidence ?? 0.5)) - ((a.strength ?? 1) * (a.confidence ?? 0.5)))
    .slice(0, n)
    .map((e) => ({
      from: labelById.get(e.sourceNodeId ?? "") ?? "—",
      to: labelById.get(e.targetNodeId ?? "") ?? "—",
      rel: (e.relationshipType ?? "relates to").replace(/_/g, " "),
      summary: e.summary ?? "",
      sentiment: e.sentiment ?? "neutral",
    }));
}

// Is a signal closed? status is authoritative (closed_at backfill is incomplete).
function isClosed(s: SignalRow): boolean {
  return /closed/i.test(s.status ?? "");
}

// How a single alert translated — short, plain-English outcome for the post-market
// review. Never invents a number; reads only the row's own outcome flags.
function outcomeLabel(s: SignalRow): string {
  if (isClosed(s)) {
    if (s.tp2_hit) return "TP2 hit";
    if (s.tp1_hit) return "TP1 hit";
    const reason = (s.exit_reason ?? "").trim();
    return reason ? reason.replace(/_/g, " ") : "Closed";
  }
  return s.tp1_hit ? "Open · TP1 hit" : "Open";
}

// Did this alert reach a take-profit target (a "win" for the day's tally)?
function isWinner(s: SignalRow): boolean {
  return Boolean(s.tp1_hit || s.tp2_hit);
}

// Post-market tally: alerts taken today, how many closed, how many tagged a target,
// how many still open.
function summarizeToday(rows: SignalRow[]): { taken: number; closed: number; winners: number; open: number } {
  let closed = 0, winners = 0, open = 0;
  for (const s of rows) {
    if (isClosed(s)) closed++; else open++;
    if (isWinner(s)) winners++;
  }
  return { taken: rows.length, closed, winners, open };
}

// Count signals per BCS ticker from a row set.
function perTicker(rows: SignalRow[]): Array<{ ticker: string; count: number }> {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const t = (r.stock ?? "").toUpperCase();
    if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([ticker, count]) => ({ ticker, count }))
    .sort((a, b) => b.count - a.count);
}

// ─── Plain-text body ──────────────────────────────────────────────────────────

function buildTextBody(p: EmailParams): string {
  const post = p.briefingType === "post";
  const lines: string[] = [];
  lines.push(post ? `Evening Hamza,` : `Good morning Hamza,`);
  lines.push(``);
  lines.push(post
    ? `Here's your post-market BCS Briefing for ${p.dateStr}.`
    : `Here's your pre-market BCS Briefing for ${p.dateStr}.`);
  lines.push(``);
  lines.push(`═══ THE BRIEF ═══`);
  lines.push(p.rawText.trim());
  lines.push(``);
  lines.push(`═══ THE CONNECTIONS ═══`);
  lines.push(`${p.nodes.length} nodes, ${p.edges.length} links, ${p.themes.length} themes in today's web.`);
  if (p.themes.length) {
    lines.push(``);
    lines.push(`Top themes:`);
    for (const t of p.themes) lines.push(`  • ${t.label ?? "—"} (${t.score ?? 0}/100)`);
  }
  const te = topEdges(p, 8);
  if (te.length) {
    lines.push(``);
    lines.push(`Strongest connections:`);
    for (const e of te) {
      lines.push(`  • ${e.from} → ${e.rel} → ${e.to}${e.summary ? `: ${e.summary}` : ""}`);
    }
  }
  lines.push(``);
  if (post) {
    const t = summarizeToday(p.todayAlerts);
    lines.push(`═══ TODAY'S ALERTS & HOW THEY TRANSLATED ═══`);
    lines.push(`${t.taken} alert${t.taken === 1 ? "" : "s"} taken today. ${t.winners} tagged a target, ${t.closed} closed, ${t.open} still open.`);
    if (p.todayAlerts.length) {
      lines.push(``);
      for (const s of p.todayAlerts) {
        const tk = (s.stock ?? "").toUpperCase();
        const ct = s.contract_type ?? "";
        lines.push(`  • ${tk} ${ct}${s.signal_title ? ` (${s.signal_title})` : ""} → ${outcomeLabel(s)}`);
      }
    } else {
      lines.push(``);
      lines.push(`No alerts were taken today.`);
    }
  } else {
    lines.push(`═══ ALGO ACTIVITY ═══`);
    lines.push(`${p.recent24h.length} signal${p.recent24h.length === 1 ? "" : "s"} fired in the last 24h. ${p.openSignals.length} position${p.openSignals.length === 1 ? "" : "s"} currently open.`);
    const pt = perTicker(p.recent24h);
    if (pt.length) {
      lines.push(``);
      lines.push(`Last 24h by ticker:`);
      for (const r of pt) lines.push(`  • ${r.ticker}: ${r.count}`);
    }
  }
  lines.push(``);
  lines.push(`Full interactive web: https://bluechipsignals.online/agents/thought-web/`);
  lines.push(``);
  lines.push(`Have a good one,`);
  lines.push(`The Algo`);
  return lines.join("\n");
}

// ─── HTML body ────────────────────────────────────────────────────────────────

function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Light markdown → HTML for the brief body: **headers**, - bullets, URLs, paragraphs.
function renderBrief(raw: string): string {
  const blocks: string[] = [];
  let listOpen = false;
  const closeList = () => { if (listOpen) { blocks.push("</ul>"); listOpen = false; } };
  const inline = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" style="color:#b3a17d;word-break:break-all;">$1</a>');

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) { closeList(); continue; }
    // Skip the brief's own H1 (already in the email header)
    if (/^(morning intelligence|bcs briefing)\b/i.test(line)) continue;
    // A line that is wholly **bold** is a section header
    const headerMatch = line.match(/^\*\*(.+?)\*\*:?$/);
    if (headerMatch) {
      closeList();
      blocks.push(`<p style="margin:22px 0 8px;font-size:13px;font-weight:700;color:#b3a17d;letter-spacing:.5px;text-transform:uppercase;">${esc(headerMatch[1])}</p>`);
      continue;
    }
    if (line.startsWith("- ")) {
      if (!listOpen) { blocks.push('<ul style="margin:0 0 8px;padding-left:18px;color:#374151;">'); listOpen = true; }
      blocks.push(`<li style="margin:4px 0;font-size:13px;line-height:1.6;">${inline(line.slice(2))}</li>`);
      continue;
    }
    closeList();
    blocks.push(`<p style="margin:0 0 12px;font-size:14px;line-height:1.65;color:#374151;">${inline(line)}</p>`);
  }
  closeList();
  return blocks.join("\n");
}

function buildHtmlBody(p: EmailParams): string {
  const post = p.briefingType === "post";
  const editionLabel = post ? "Post-Market" : "Pre-Market";
  const sentimentColor = (s: string) =>
    s === "bullish" ? "#16a34a" : s === "bearish" ? "#dc2626" : "#6b7280";

  // Connections breakdown
  const themeRows = p.themes.map((t) => {
    const score = Math.max(0, Math.min(100, Number(t.score ?? 0)));
    return `
      <tr>
        <td style="padding:6px 0;font-size:13px;color:#111827;width:42%;">${esc(t.label ?? "—")}</td>
        <td style="padding:6px 0;width:58%;">
          <div style="background:#eef0f3;border-radius:999px;height:8px;width:100%;">
            <div style="background:#b3a17d;height:8px;border-radius:999px;width:${score}%;"></div>
          </div>
        </td>
      </tr>`;
  }).join("");

  const edgeRows = topEdges(p, 8).map((e) => `
    <li style="margin:8px 0;font-size:13px;line-height:1.55;color:#374151;">
      <span style="font-weight:700;color:#111827;">${esc(e.from)}</span>
      <span style="color:#9ca3af;"> ${esc(e.rel)} </span>
      <span style="font-weight:700;color:#111827;">${esc(e.to)}</span>
      ${e.summary ? `<br><span style="color:#6b7280;border-left:2px solid ${sentimentColor(e.sentiment)};padding-left:8px;display:inline-block;margin-top:3px;">${esc(e.summary)}</span>` : ""}
    </li>`).join("");

  // Algo activity
  const pt = perTicker(p.recent24h);
  const tickerChips = BCS_TICKERS.map((t) => {
    const hit = pt.find((r) => r.ticker === t);
    const n = hit?.count ?? 0;
    const active = n > 0;
    return `<span style="display:inline-block;padding:5px 11px;border-radius:999px;font-size:12px;font-weight:700;margin:0 6px 6px 0;${active ? "background:#080B0F;color:#b3a17d;border:1px solid #b3a17d;" : "background:#f4f5f7;color:#9ca3af;border:1px solid #e5e7eb;"}">${esc(t)}${active ? ` · ${n}` : ""}</span>`;
  }).join("");

  const openRows = p.openSignals.slice(0, 8).map((s) => `
    <tr>
      <td style="padding:5px 0;font-size:13px;font-weight:700;color:#111827;">${esc((s.stock ?? "").toUpperCase())}</td>
      <td style="padding:5px 0;font-size:13px;color:#6b7280;">${esc(s.contract_type ?? "")}</td>
      <td style="padding:5px 0;font-size:12px;color:#9ca3af;">${esc(s.signal_title ?? "")}</td>
    </tr>`).join("");

  // Post-market: today's alerts + how they translated (one row per alert).
  const todayTally = summarizeToday(p.todayAlerts);
  const alertRows = p.todayAlerts.map((s) => {
    const closed = isClosed(s);
    const win = isWinner(s);
    const chipColor = win ? "#16a34a" : closed ? "#dc2626" : "#6b7280";
    return `
    <tr>
      <td style="padding:6px 0;font-size:13px;font-weight:700;color:#111827;">${esc((s.stock ?? "").toUpperCase())}</td>
      <td style="padding:6px 0;font-size:13px;color:#6b7280;">${esc(s.contract_type ?? "")}</td>
      <td style="padding:6px 0;font-size:12px;color:#9ca3af;">${esc(s.signal_title ?? "")}</td>
      <td style="padding:6px 0;font-size:12px;font-weight:700;text-align:right;color:${chipColor};">${esc(outcomeLabel(s))}</td>
    </tr>`;
  }).join("");

  const todayAlertsInner = `
    <p style="margin:0 0 12px;font-size:14px;color:#374151;line-height:1.6;">
      <strong style="color:#111827;">${todayTally.taken}</strong> alert${todayTally.taken === 1 ? "" : "s"} taken today ·
      <strong style="color:#16a34a;">${todayTally.winners}</strong> tagged a target ·
      <strong style="color:#111827;">${todayTally.closed}</strong> closed ·
      <strong style="color:#111827;">${todayTally.open}</strong> still open.
    </p>
    ${alertRows
      ? `<table style="width:100%;border-collapse:collapse;">${alertRows}</table>`
      : '<p style="font-size:13px;color:#9ca3af;">No alerts were taken today.</p>'}`;

  const algoActivityInner = `
    <p style="margin:0 0 12px;font-size:14px;color:#374151;line-height:1.6;">
      <strong style="color:#111827;">${p.recent24h.length}</strong> signal${p.recent24h.length === 1 ? "" : "s"} fired in the last 24h ·
      <strong style="color:#111827;">${p.openSignals.length}</strong> position${p.openSignals.length === 1 ? "" : "s"} open.
    </p>
    <div style="margin-bottom:14px;">${tickerChips}</div>
    ${openRows ? `<p style="margin:6px 0 6px;font-size:13px;font-weight:700;color:#111827;">Open positions</p><table style="width:100%;border-collapse:collapse;">${openRows}</table>` : ""}`;

  const section = (title: string, inner: string) => `
    <tr><td style="padding:28px 32px 0;">
      <p style="margin:0 0 14px;font-size:15px;font-weight:700;color:#080B0F;border-bottom:2px solid #b3a17d;padding-bottom:8px;">${esc(title)}</p>
      ${inner}
    </td></tr>`;

  return `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:640px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#080B0F;padding:26px 32px;">
            <p style="margin:0;font-size:13px;color:#b3a17d;letter-spacing:1.5px;text-transform:uppercase;font-weight:600;">Blue Chip Signals</p>
            <p style="margin:6px 0 0;font-size:21px;color:#ffffff;font-weight:700;">BCS Briefing</p>
            <p style="margin:4px 0 0;font-size:13px;color:#6b7280;">${esc(editionLabel)} &middot; ${esc(p.dateStr)}</p>
          </td>
        </tr>

        ${section("The Brief", renderBrief(p.rawText))}

        ${section("The Connections", `
          <p style="margin:0 0 14px;font-size:13px;color:#6b7280;">${p.nodes.length} nodes · ${p.edges.length} links · ${p.themes.length} themes in today's web.</p>
          ${themeRows ? `<table style="width:100%;border-collapse:collapse;margin-bottom:14px;">${themeRows}</table>` : ""}
          ${edgeRows ? `<p style="margin:6px 0 6px;font-size:13px;font-weight:700;color:#111827;">Strongest connections</p><ul style="margin:0;padding-left:18px;">${edgeRows}</ul>` : '<p style="font-size:13px;color:#9ca3af;">No connections recorded yet.</p>'}
        `)}

        ${post
          ? section("Today's Alerts & How They Translated", todayAlertsInner)
          : section("Algo Activity", algoActivityInner)}

        <tr><td style="padding:26px 32px 0;">
          <a href="https://bluechipsignals.online/agents/thought-web/" style="display:inline-block;padding:12px 24px;background:#080B0F;color:#b3a17d;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;border:1px solid #b3a17d;">
            Open the interactive web &rarr;
          </a>
        </td></tr>

        <tr><td style="padding:24px 32px 28px;">
          <p style="margin:18px 0 0;font-size:12px;color:#9ca3af;border-top:1px solid #f0f0f0;padding-top:16px;">
            Generated by the BCS Briefing session from live market research. Market commentary for context only — not financial advice, no guaranteed outcomes.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();
}
