// briefing-desk-unsubscribe — public one-click unsubscribe for The Briefing Desk.
//
// Flips a briefing_desk_subscribers row to status='unsubscribed' by its
// confirm_token, then returns a small branded confirmation page. Public by design
// (verify_jwt = false): the link is opened straight from an email client, with no
// session. The opaque per-subscriber token is the only credential, and it can only
// ever DEACTIVATE a subscription (never read the list or change anyone else).
//
// GET  /briefing-desk-unsubscribe?token=<uuid>   ← link clicks
// POST /briefing-desk-unsubscribe (List-Unsubscribe-Post one-click) with the same
//      token in the query string.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function page(title: string, message: string, status = 200): Response {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title} - The Briefing Desk</title></head>
<body style="margin:0;background:#080B0F;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#fff;">
  <div style="max-width:440px;margin:0 auto;padding:90px 24px;text-align:center;">
    <div style="font-family:Georgia,serif;font-size:18px;color:#E2CFB5;letter-spacing:0.5px;margin-bottom:28px;">The Briefing Desk</div>
    <h1 style="font-size:24px;font-weight:600;margin:0 0 12px;">${title}</h1>
    <p style="color:#A0A0A0;font-size:15px;line-height:1.6;margin:0 0 28px;">${message}</p>
    <a href="https://bluechipsignals.online/briefings" style="display:inline-block;border:1px solid #b3a17d;color:#E2CFB5;text-decoration:none;font-size:14px;padding:11px 22px;border-radius:999px;">Back to The Briefing Desk</a>
  </div>
</body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });
  }
  if (req.method !== "GET" && req.method !== "POST") {
    return page("Unsupported", "This link can't be opened that way.", 405);
  }

  const token = (new URL(req.url).searchParams.get("token") || "").trim();
  if (!UUID_RE.test(token)) {
    return page("Invalid link", "This unsubscribe link is malformed or incomplete.", 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return page("Something went wrong", "We couldn't process your request. Please try again later.", 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // Only ever deactivate; never expose whether the token matched a real address.
    const { data, error } = await admin
      .from("briefing_desk_subscribers")
      .update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString() })
      .eq("confirm_token", token)
      .neq("status", "unsubscribed")
      .select("id");
    if (error) throw error;

    const already = !data || data.length === 0;
    return page(
      "You're unsubscribed",
      already
        ? "You're no longer subscribed to The Briefing Desk. No more emails will be sent."
        : "You've been removed from The Briefing Desk. You won't receive any more daily emails.",
    );
  } catch (_err) {
    return page("Something went wrong", "We couldn't process your request. Please try again later.", 500);
  }
});
