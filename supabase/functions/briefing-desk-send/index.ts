// briefing-desk-send — emails a published Briefing Desk issue to its subscribers.
//
// Sends one published `briefing_desk` row to every ACTIVE
// `briefing_desk_subscribers` whose `editions` include the issue's edition, via
// Resend (RESEND_API_KEY). Idempotent: once an issue has `sent_at`, a re-send is
// skipped unless { force: true }. Mirrors morning-brief-notify's Resend usage, but
// this one is subscriber-facing (not the founder brief).
//
// Auth (verify_jwt = false; validated in-function):
//   • a service_role JWT  → allowed (scheduler path), OR
//   • a signed-in site-staff/admin user → allowed (admin "Send" button).
//
// Payload: { "slug": "nvda-coils-1280" }            ← send this exact issue
//          { "briefing_date": "YYYY-MM-DD",          ← or: latest published, unsent
//            "edition": "morning" | "postmarket" }      issue for a date+edition
//          optional: { "force": true }                ← re-send even if already sent
//
// From: BRIEFING_DESK_FROM_EMAIL || FULFILLMENT_FROM_EMAIL || support@bluechipsignals.online

import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SITE_URL = "https://bluechipsignals.online";
const EDITION_LABEL: Record<string, string> = {
  morning: "Morning Edition",
  postmarket: "Post-Market Edition",
};
const STAFF_ROLES = ["admin", "staff", "owner", "super_admin", "superadmin"];

// Force a staff-typed title's Pre-Market/Post-Market tag to match the row's
// actual edition, so a copy-pasted heading from the wrong edition never
// reaches the subject line or the email/page body.
function editionCorrectTitle(title: string, edition: string): string {
  const label = edition === "postmarket" ? "Post-Market" : "Pre-Market";
  return (title || "").replace(/\(Pre-Market\)|\(Post-Market\)/i, `(${label})`);
}

interface Subscriber {
  email: string;
  confirm_token: string;
}
interface Briefing {
  id: string;
  slug: string;
  edition: string;
  issue_no: number | null;
  title: string;
  dek: string | null;
  body: string | null;
  tickers: string[] | null;
  read_minutes: number | null;
  published_at: string | null;
  sent_at: string | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function fromEmail(): string {
  return (
    Deno.env.get("BRIEFING_DESK_FROM_EMAIL") ||
    Deno.env.get("FULFILLMENT_FROM_EMAIL") ||
    "support@bluechipsignals.online"
  );
}

function decodeJwtRole(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/")
      .padEnd(Math.ceil(payload.length / 4) * 4, "=");
    return (JSON.parse(atob(b64)) as { role?: unknown }).role as string ?? null;
  } catch {
    return null;
  }
}

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string
  ));
}

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      weekday: "long", month: "long", day: "numeric", year: "numeric",
    });
  } catch {
    return "";
  }
}

// Branded HTML email. Inline styles only — email clients strip <style> and most
// modern CSS. Light surface for deliverability + readability, gold accents.
function buildHtml(b: Briefing, unsubUrl: string): string {
  const articleUrl = `${SITE_URL}/briefing?slug=${encodeURIComponent(b.slug)}`;
  const meta = [
    EDITION_LABEL[b.edition] || b.edition,
    b.issue_no ? `Issue No. ${esc(b.issue_no)}` : "",
    fmtDate(b.published_at),
    b.read_minutes ? `${esc(b.read_minutes)} min read` : "",
  ].filter(Boolean).join(" &middot; ");
  const tickers = (b.tickers || []).map((t) =>
    `<span style="display:inline-block;font-family:'Courier New',monospace;font-size:11px;color:#8a784f;border:1px solid #e3dac4;border-radius:40px;padding:3px 9px;margin:0 4px 4px 0;">${esc(t)}</span>`
  ).join("");

  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#0b0e13;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0e13;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;">
        <tr><td style="background:#080B0F;padding:20px 28px;border-bottom:2px solid #b3a17d;">
          <span style="font-family:Georgia,serif;font-size:17px;color:#E2CFB5;letter-spacing:0.5px;">The Briefing Desk</span>
          <span style="font-family:Arial,sans-serif;font-size:11px;color:#7d828c;float:right;padding-top:4px;">Blue Chip Signals</span>
        </td></tr>
        <tr><td style="padding:30px 32px 8px;">
          <div style="font-family:'Courier New',monospace;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#a18f63;margin-bottom:12px;">${meta}</div>
          <h1 style="margin:0 0 12px;font-family:Georgia,serif;font-weight:500;font-size:27px;line-height:1.18;color:#14181f;">${esc(b.title)}</h1>
          ${b.dek ? `<p style="margin:0 0 16px;font-family:Georgia,serif;font-style:italic;font-size:17px;line-height:1.5;color:#566;">${esc(b.dek)}</p>` : ""}
          ${tickers ? `<div style="padding-bottom:8px;">${tickers}</div>` : ""}
        </td></tr>
        <tr><td style="padding:8px 32px 4px;font-family:Georgia,serif;font-size:16px;line-height:1.75;color:#2b3038;">
          ${b.body || "<p>Read the full briefing on the site.</p>"}
        </td></tr>
        <tr><td style="padding:18px 32px 30px;">
          <a href="${articleUrl}" style="display:inline-block;background:#b3a17d;color:#080B0F;font-family:Arial,sans-serif;font-weight:bold;font-size:14px;text-decoration:none;padding:12px 26px;border-radius:10px;">Read on the site &rarr;</a>
        </td></tr>
        <tr><td style="padding:18px 32px 26px;border-top:1px solid #ececec;font-family:Arial,sans-serif;font-size:11px;line-height:1.7;color:#9a9a9a;">
          The Briefing Desk is educational market commentary from Blue Chip Signals. It is not personalized investment advice and not a recommendation to buy or sell any security or option. Options trading involves substantial risk, including possible total loss.
          <br><br>
          You're receiving this because you subscribed at bluechipsignals.online.
          <a href="${unsubUrl}" style="color:#7d828c;text-decoration:underline;">Unsubscribe</a>.
        </td></tr>
      </table>
    </td></tr>
  </table>
  </body></html>`;
}

function buildText(b: Briefing, unsubUrl: string): string {
  const articleUrl = `${SITE_URL}/briefing?slug=${encodeURIComponent(b.slug)}`;
  return [
    `THE BRIEFING DESK — ${EDITION_LABEL[b.edition] || b.edition}`,
    fmtDate(b.published_at),
    "",
    b.title,
    b.dek || "",
    "",
    `Read the full briefing: ${articleUrl}`,
    "",
    "Educational market commentary, not personalized investment advice. Options trading involves substantial risk, including possible total loss.",
    `Unsubscribe: ${unsubUrl}`,
  ].filter((l) => l !== undefined).join("\n");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!resendApiKey) return json({ error: "RESEND_API_KEY not configured." }, 500);
  if (!supabaseUrl || !serviceKey) return json({ error: "Supabase env not configured." }, 500);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // ── Auth: service_role JWT (scheduler) OR a signed-in staff user (admin UI) ──
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ error: "Missing Authorization header." }, 401);
  if (decodeJwtRole(token) !== "service_role") {
    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    const userId = userData?.user?.id;
    if (userErr || !userId) return json({ error: "Invalid session." }, 401);
    const { data: staff } = await admin.from("bcs_site_staff").select("user_id").eq("user_id", userId).maybeSingle();
    let allowed = !!staff?.user_id;
    if (!allowed) {
      const { data: prof } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
      allowed = STAFF_ROLES.includes(String(prof?.role || "").toLowerCase());
    }
    if (!allowed) return json({ error: "Forbidden: site staff only." }, 403);
  }

  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const force = body?.force === true;
    const slug = typeof body?.slug === "string" ? body.slug.trim() : "";

    // Resolve the target issue: explicit slug, or latest published+unsent for a date+edition.
    let q = admin.from("briefing_desk")
      .select("id, slug, edition, issue_no, title, dek, body, tickers, read_minutes, published_at, sent_at")
      .eq("status", "published");
    if (slug) {
      q = q.eq("slug", slug);
    } else {
      const edition = String(body?.edition ?? "").trim().toLowerCase();
      const date = String(body?.briefing_date ?? "").trim();
      if (edition !== "morning" && edition !== "postmarket") {
        return json({ error: "Provide a slug, or briefing_date + edition." }, 400);
      }
      q = q.eq("edition", edition);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        q = q.gte("published_at", `${date}T00:00:00Z`).lt("published_at", `${date}T23:59:59Z`);
      }
      q = q.order("published_at", { ascending: false }).limit(1);
    }

    const { data: rows, error: bErr } = await q;
    if (bErr) throw bErr;
    const briefing = (Array.isArray(rows) ? rows[0] : rows) as Briefing | undefined;
    if (!briefing) return json({ error: "No matching published briefing found." }, 404);
    briefing.title = editionCorrectTitle(briefing.title, briefing.edition);

    if (briefing.sent_at && !force) {
      return json({ ok: true, skipped: true, reason: "already_sent", slug: briefing.slug, sent_at: briefing.sent_at });
    }

    // Active subscribers whose edition preference includes this edition.
    const { data: subs, error: sErr } = await admin
      .from("briefing_desk_subscribers")
      .select("email, confirm_token")
      .eq("status", "active")
      .contains("editions", [briefing.edition]);
    if (sErr) throw sErr;
    const recipients = (subs || []) as Subscriber[];

    if (!recipients.length) {
      await admin.from("briefing_desk").update({ sent_at: new Date().toISOString(), recipients_count: 0 }).eq("id", briefing.id);
      return json({ ok: true, recipients: 0, slug: briefing.slug, note: "No active subscribers for this edition." });
    }

    const subject = `${EDITION_LABEL[briefing.edition] || "Briefing"}: ${briefing.title}`;
    const from = fromEmail();

    // Resend batch endpoint: up to 100 messages per call. Personalize the
    // unsubscribe link per recipient via their confirm_token.
    let sent = 0;
    const failures: string[] = [];
    for (let i = 0; i < recipients.length; i += 100) {
      const chunk = recipients.slice(i, i + 100);
      const batch = chunk.map((r) => {
        const unsub = `${supabaseUrl}/functions/v1/briefing-desk-unsubscribe?token=${encodeURIComponent(r.confirm_token)}`;
        return {
          from,
          to: [r.email],
          subject,
          html: buildHtml(briefing, unsub),
          text: buildText(briefing, unsub),
          headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        };
      });
      const resp = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(batch),
      });
      if (resp.ok) {
        sent += chunk.length;
      } else {
        failures.push(`chunk ${i / 100}: ${resp.status} ${await resp.text()}`);
      }
    }

    if (sent > 0) {
      await admin.from("briefing_desk")
        .update({ sent_at: new Date().toISOString(), recipients_count: sent })
        .eq("id", briefing.id);
    }

    return json({
      ok: sent > 0,
      slug: briefing.slug,
      edition: briefing.edition,
      recipients: sent,
      failed: recipients.length - sent,
      errors: failures.length ? failures : undefined,
    }, sent > 0 ? 200 : 502);
  } catch (err) {
    return json({ error: String((err as Error)?.message || err) }, 500);
  }
});
