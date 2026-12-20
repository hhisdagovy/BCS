import { createClient } from "npm:@supabase/supabase-js@2.57.4";

import { kickMemberChannels, notifyMemberOnTelegram } from "../_shared/kick-member.ts";
import {
  formatTrialEnd,
  TRIAL_WARNING_HOURS,
  VIGIL_PICK_GRACE_HOURS,
} from "../_shared/trial.ts";
import {
  pricingUrlFor,
  sendBcsEmail,
  trialExpiredEmail,
  trialVigilPendingClosedEmail,
  trialWarningEmail,
} from "../_shared/trial-email.ts";

/**
 * The trial clock. A VPS cron calls this every fifteen minutes with the
 * service role key, and every pass is safe to repeat.
 *
 *   1. Warn once, inside the last day, by email and on Telegram.
 *   2. Expire what has ended: revoke, kick exactly the channels the
 *      trial granted, and say why with the way back attached.
 *   3. Close the trial's channels for a Vigil buyer who still hasn't
 *      picked an engine two days after paying.
 *
 * The expiry update only touches a row that is still an active trial,
 * so somebody who pays in the same window can't be kicked by a pass
 * that read their row a minute earlier. Conversion clears the trial
 * dates too, which makes a paid member structurally invisible here.
 *
 * Access doesn't depend on this job running. entitledTickers and the
 * signal RLS function both refuse an ended trial on their own, so a
 * dead cron delays the kick and the goodbye, never the closing.
 *
 * The optional { "now": "<iso>" } body moves the clock for a proof run.
 * It sits behind the same service-role check as everything else here,
 * so the only caller who can compress a week is the one who already
 * holds the keys to the database.
 *
 * Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * APP_LOGIN_URL, FULFILLMENT_FROM_EMAIL, POSTMARK_SERVER_TOKEN or
 * RESEND_API_KEY, TELEGRAM_SUPPORT_BOT_TOKEN, TELEGRAM_CHAT_ID_<TICKER>.
 */

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function getSupabaseAdmin() {
  return createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type Supa = ReturnType<typeof getSupabaseAdmin>;
// deno-lint-ignore no-explicit-any
type Trial = Record<string, any>;

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function firstNameOf(trial: Trial): string {
  return String(trial.first_name || "").trim() || "there";
}

async function warn(supabase: Supa, trial: Trial, now: Date) {
  // Claim the warning first, conditionally, so two overlapping passes
  // can't send it twice. A failed email hands the claim back.
  const { data: claimed } = await supabase.from("bcs_trials")
    .update({ warning_sent_at: now.toISOString(), updated_at: now.toISOString() })
    .eq("id", trial.id).eq("status", "active").is("warning_sent_at", null)
    .select("id");
  if (!claimed?.length) return null;
  try {
    await sendBcsEmail(trial.email, trialWarningEmail({
      firstName: firstNameOf(trial),
      endsAt: trial.ends_at,
      checkoutUrl: pricingUrlFor(trial.email),
    }));
  } catch (error) {
    await supabase.from("bcs_trials").update({ warning_sent_at: null }).eq("id", trial.id);
    throw error;
  }
  await notifyMemberOnTelegram(
    supabase,
    trial.user_id,
    trial.email,
    `Your trial ends ${formatTrialEnd(trial.ends_at)}. At that point these channels and the dashboard close on their own, and there's no card on file, so nothing charges you.\n\nIf the week earned it: ${pricingUrlFor(trial.email)}`,
  );
  return trial.email;
}

async function expire(supabase: Supa, trial: Trial, now: Date) {
  const granted: string[] = Array.isArray(trial.granted_tickers) ? trial.granted_tickers : [];
  // Only a row that is still an active trial gets revoked. A conversion
  // in the same window cleared the dates and changed the plan, so this
  // update matches nothing and the kick below never runs.
  const { data: revoked, error } = await supabase.from("bcs_entitlements")
    .update({
      entitlement_status: "revoked",
      fulfillment_status: "revoked",
      revoked_at: now.toISOString(),
      revocation_reason: "trial_expired",
      updated_at: now.toISOString(),
    })
    .eq("user_id", trial.user_id)
    .eq("entitlement_status", "active")
    .not("trial_ends_at", "is", null)
    .lte("trial_ends_at", now.toISOString())
    .select("id");
  if (error) throw new Error(error.message || "Unable to revoke the ended trial.");
  if (!revoked?.length) return null;

  await supabase.from("bcs_channel_access")
    .update({ entitlement_status: "revoked", telegram_channels: [], updated_at: now.toISOString() })
    .eq("user_id", trial.user_id);

  const kick = await kickMemberChannels(supabase, {
    userId: trial.user_id,
    email: trial.email,
    tickers: granted,
    reason: "trial_expired",
  });
  await supabase.from("bcs_trials").update({
    status: "expired",
    expired_at: now.toISOString(),
    kick_result: { reason: "trial_expired", at: now.toISOString(), granted, ...kick },
    updated_at: now.toISOString(),
  }).eq("id", trial.id).eq("status", "active");

  await sendBcsEmail(trial.email, trialExpiredEmail({ firstName: firstNameOf(trial), checkoutUrl: pricingUrlFor(trial.email) }));
  await notifyMemberOnTelegram(
    supabase,
    trial.user_id,
    trial.email,
    `Your 7 days are up, so I've closed the signal channels and the dashboard. Nothing was charged. You never gave us a card.\n\nThe way back is one checkout, and your account still works: ${pricingUrlFor(trial.email)}`,
  );
  return { email: trial.email, kick };
}

/** Vigil buys one engine, and the pick is what normally closes the
 *  other ten. Somebody who never picks would keep eleven channels for
 *  a one-engine price, so after two days the trial's channels close
 *  and the pick reopens exactly the one they chose. */
async function closeUnpickedVigil(supabase: Supa, trial: Trial, now: Date) {
  const { data: entitlement } = await supabase.from("bcs_entitlements")
    .select("entitlement_status, plan").eq("user_id", trial.user_id).maybeSingle();
  if (
    !entitlement || entitlement.entitlement_status !== "pending_channel_selection" ||
    entitlement.plan !== "single"
  ) {
    return null;
  }
  const granted: string[] = Array.isArray(trial.granted_tickers) ? trial.granted_tickers : [];
  const kick = await kickMemberChannels(supabase, {
    userId: trial.user_id,
    email: trial.email,
    tickers: granted,
    reason: "trial_vigil_pick_timeout",
  });
  await supabase.from("bcs_trials").update({
    kick_result: { reason: "trial_vigil_pick_timeout", at: now.toISOString(), granted, ...kick },
    updated_at: now.toISOString(),
  }).eq("id", trial.id);
  await sendBcsEmail(trial.email, trialVigilPendingClosedEmail({ firstName: firstNameOf(trial) }));
  await notifyMemberOnTelegram(
    supabase,
    trial.user_id,
    trial.email,
    "Your Vigil seat is paid for and still waiting on your engine, so I've closed the trial's channels for now. Pick your engine on the dashboard and I'll walk you straight back into that one.",
  );
  return { email: trial.email, kick };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const auth = request.headers.get("authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!bearer || bearer !== requireEnv("SUPABASE_SERVICE_ROLE_KEY")) {
    return json({ error: "Unauthorized." }, 401);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const now = body?.now ? new Date(String(body.now)) : new Date();
    if (Number.isNaN(now.getTime())) return json({ error: "now isn't a date." }, 400);
    const supabase = getSupabaseAdmin();
    const result = {
      now: now.toISOString(),
      warned: [] as string[],
      // deno-lint-ignore no-explicit-any
      expired: [] as any[],
      // deno-lint-ignore no-explicit-any
      vigilClosed: [] as any[],
      errors: [] as string[],
    };
    const run = async (label: string, trial: Trial, fn: () => Promise<unknown>) => {
      try {
        return await fn();
      } catch (error) {
        // One member's bad email address must not stop the clock for
        // everyone behind them. The next pass retries what failed,
        // because the guards above only claim work that finished.
        const message = error instanceof Error ? error.message : String(error);
        console.error(`trial-lifecycle ${label} failed`, { trial: trial.id, message });
        result.errors.push(`${label}:${trial.id}:${message}`);
        return null;
      }
    };

    const warningEdge = new Date(now.getTime() + TRIAL_WARNING_HOURS * 3600 * 1000);
    const { data: warningDue } = await supabase.from("bcs_trials").select("*")
      .eq("status", "active").is("warning_sent_at", null)
      .gt("ends_at", now.toISOString()).lte("ends_at", warningEdge.toISOString());
    for (const trial of warningDue ?? []) {
      const sent = await run("warn", trial, () => warn(supabase, trial, now));
      if (sent) result.warned.push(sent as string);
    }

    const { data: expiryDue } = await supabase.from("bcs_trials").select("*")
      .eq("status", "active").lte("ends_at", now.toISOString());
    for (const trial of expiryDue ?? []) {
      const done = await run("expire", trial, () => expire(supabase, trial, now));
      if (done) result.expired.push(done);
    }

    const pickEdge = new Date(now.getTime() - VIGIL_PICK_GRACE_HOURS * 3600 * 1000);
    const { data: unpicked } = await supabase.from("bcs_trials").select("*")
      .eq("status", "converted").eq("converted_plan", "single")
      .is("kick_result", null).lte("converted_at", pickEdge.toISOString());
    for (const trial of unpicked ?? []) {
      const done = await run("vigil", trial, () => closeUnpickedVigil(supabase, trial, now));
      if (done) result.vigilClosed.push(done);
    }

    return json(result, result.errors.length ? 207 : 200);
  } catch (error) {
    console.error("trial-lifecycle failed", error);
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
