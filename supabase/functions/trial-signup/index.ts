import { createClient } from "npm:@supabase/supabase-js@2.57.4";

import { checkoutCorsOrigin } from "../_shared/checkout.ts";
import {
  createAuthUser,
  ensureTelegramDeepLink,
  findAuthUserByEmail,
  generateSetPasswordLink,
} from "../_shared/member-account.ts";
import { LIVE_TICKERS } from "../_shared/tickers.ts";
import {
  TRIAL_EMAIL_LIMIT,
  TRIAL_EMAIL_WINDOW_MS,
  TRIAL_IP_LIMIT,
  TRIAL_IP_WINDOW_MS,
  trialWelcomePending,
  trialWindow,
  validateTrialSignupBody,
} from "../_shared/trial.ts";
import {
  sendBcsEmail,
  trialAlreadyUsedEmail,
  trialExistingAccountEmail,
  trialWelcomeEmail,
} from "../_shared/trial-email.ts";

/**
 * The no-card trial's front door.
 *
 *   POST { first_name, last_name, email, terms_accepted: true }
 *     -> { ok: true, message: "Check your email..." }
 *
 * The response is the same whether the trial started, the address
 * already had one, or the address already pays us. The truth goes to
 * the inbox, where only the owner reads it, so this endpoint can't be
 * used to learn who our members are. One trial per email is the unique
 * constraint on bcs_trials, not a check that two racing requests can
 * both pass. One trial per Telegram identity is claimed later, in the
 * bot, because that's the first moment we know who they are there.
 *
 * Access itself is plan "full" with trial dates beside it. Every reader
 * already understands full, and the date closes the door on its own if
 * the expiry job ever dies.
 *
 * Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * APP_LOGIN_URL, FULFILLMENT_FROM_EMAIL, POSTMARK_SERVER_TOKEN or
 * RESEND_API_KEY, TELEGRAM_SUPPORT_BOT_USERNAME.
 */

const GENERIC = {
  ok: true,
  message: "Check your email. Your password link and your Telegram connect link are on their way.",
};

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

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "content-type";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function json(origin: string | null, payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: corsHeaders(origin) });
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0].trim() || request.headers.get("cf-connecting-ip") || "unknown";
}

/** Hashed with the service key as salt. The attempts table needs to
 *  count an address, never to know it. */
async function hashIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(`${requireEnv("SUPABASE_SERVICE_ROLE_KEY")}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Durable limits. An in-memory limiter is fine for Stripe sessions and
 *  useless here, since edge isolates come and go and this endpoint
 *  creates accounts. */
async function overLimit(
  supabase: Supa,
  ipHash: string,
  email: string,
  now: Date,
  options: { pendingWelcome?: boolean } = {},
) {
  const count = async (column: string, value: string, sinceMs: number) => {
    const { count: n, error } = await supabase
      .from("bcs_trial_signup_attempts")
      .select("id", { count: "exact", head: true })
      .eq(column, value)
      .gte("created_at", new Date(now.getTime() - sinceMs).toISOString());
    if (error) throw new Error(error.message || "Unable to check signup attempts.");
    return n ?? 0;
  };
  if (await count("ip_hash", ipHash, TRIAL_IP_WINDOW_MS) >= TRIAL_IP_LIMIT) return true;
  // A trial whose welcome never left doesn't spend its retries against
  // the per-email day limit. The attempts before it were mostly our mail
  // provider failing, and three eager retries during an outage shouldn't
  // lock the member out of their own password link for a day. The IP
  // limit above still binds every try, the attempt still gets recorded
  // below, and the welcome stamp on the first successful send closes
  // this door for good.
  if (
    !options.pendingWelcome &&
    await count("email", email, TRIAL_EMAIL_WINDOW_MS) >= TRIAL_EMAIL_LIMIT
  ) return true;
  const { error } = await supabase.from("bcs_trial_signup_attempts")
    .insert({ ip_hash: ipHash, email });
  if (error) throw new Error(error.message || "Unable to record the signup attempt.");
  return false;
}

const TRIAL_COLUMNS =
  "id, status, user_id, first_name, started_at, ends_at, granted_tickers, welcome_sent_at";

async function loadTrial(supabase: Supa, email: string) {
  const { data } = await supabase
    .from("bcs_trials").select(TRIAL_COLUMNS).eq("email", email).maybeSingle();
  return data ?? null;
}

/** Entitlement plus channel access, written from one set of trial facts.
 *  Signup runs it with the window it just opened. A welcome retry runs it
 *  again from the ledger when the first attempt died between the ledger
 *  insert and the grant, because a welcome link into an account with no
 *  entitlement helps nobody. */
async function grantTrialAccess(supabase: Supa, params: {
  userId: string;
  email: string;
  startedAt: string;
  endsAt: string;
  granted: string[];
  now: Date;
  entitlement?: boolean;
}) {
  if (params.entitlement !== false) {
    const { error } = await supabase.from("bcs_entitlements").upsert({
      user_id: params.userId,
      email: params.email,
      // The migration widens the product_key check to allow this, the same
      // inspect-then-widen pattern Oculus needed. Trial stays readable in
      // admin instead of hiding inside "oculus".
      product_key: "trial",
      plan_key: "full",
      plan: "full",
      allowed_ticker: null,
      allowed_tickers: params.granted,
      fulfillment_status: "active",
      entitlement_status: "active",
      trial_started_at: params.startedAt,
      trial_ends_at: params.endsAt,
      revoked_at: null,
      revocation_reason: null,
      updated_at: params.now.toISOString(),
    }, { onConflict: "user_id" });
    if (error) throw new Error(error.message || "Unable to grant trial access.");
  }
  const { error: accessError } = await supabase.from("bcs_channel_access").upsert({
    user_id: params.userId,
    entitlement_status: "active",
    telegram_channels: params.granted,
    updated_at: params.now.toISOString(),
  }, { onConflict: "user_id" });
  if (accessError) throw new Error(accessError.message || "Unable to grant channel access.");
}

/** The welcome, plus the stamp that says it left. The recovery link is
 *  minted fresh every time, since the one from a failed attempt either
 *  never arrived or has been sitting in a dead send. The bot link is the
 *  opposite: ensureTelegramDeepLink reuses the member's existing token,
 *  so a retry can't split them across two Telegram identities. */
async function sendWelcome(supabase: Supa, params: {
  trialId: string;
  userId: string;
  email: string;
  firstName: string;
  endsAt: string;
  granted: string[];
  now: Date;
}) {
  const [setPasswordLink, telegramDeepLink] = await Promise.all([
    generateSetPasswordLink(supabase, params.email),
    ensureTelegramDeepLink(supabase, params.userId, params.email),
  ]);
  await sendBcsEmail(params.email, trialWelcomeEmail({
    firstName: params.firstName,
    endsAt: params.endsAt,
    tickers: params.granted,
    setPasswordLink,
    telegramDeepLink,
  }));
  const { error } = await supabase.from("bcs_trials")
    .update({ welcome_sent_at: params.now.toISOString(), updated_at: params.now.toISOString() })
    .eq("id", params.trialId)
    .is("welcome_sent_at", null);
  // The email is already in their inbox. Failing the request now would
  // tell them the trial didn't start while they're reading the proof it
  // did, and a retry would only send a second copy.
  if (error) console.error("trial welcome sent but not stamped", { error: error.message });
}

/** A retry for a trial whose welcome never arrived. Returns false when
 *  the account underneath is no longer an active trial, a hand revocation
 *  or a purchase the ledger hasn't caught up with, because healing that
 *  row would hand back access somebody took away on purpose. */
async function resendPendingWelcome(
  supabase: Supa,
  trial: NonNullable<Awaited<ReturnType<typeof loadTrial>>>,
  email: string,
  now: Date,
): Promise<boolean> {
  const granted: string[] = Array.isArray(trial.granted_tickers) && trial.granted_tickers.length
    ? trial.granted_tickers
    : [...LIVE_TICKERS];
  const { data: entitlement } = await supabase.from("bcs_entitlements")
    .select("entitlement_status, trial_ends_at").eq("user_id", trial.user_id).maybeSingle();
  if (entitlement && (entitlement.entitlement_status !== "active" || !entitlement.trial_ends_at)) {
    return false;
  }
  await grantTrialAccess(supabase, {
    userId: trial.user_id,
    email,
    startedAt: trial.started_at,
    endsAt: trial.ends_at,
    granted,
    now,
    entitlement: !entitlement,
  });
  await sendWelcome(supabase, {
    trialId: trial.id,
    userId: trial.user_id,
    email,
    // The name from the ledger, not this retry's form. It's their trial
    // either way, and the retry shouldn't rename it.
    firstName: String(trial.first_name || "").trim() || "there",
    endsAt: trial.ends_at,
    granted,
    now,
  });
  return true;
}

async function startTrial(
  supabase: Supa,
  params: { firstName: string; lastName: string; email: string },
  now: Date,
  existingTrial: Awaited<ReturnType<typeof loadTrial>>,
) {
  const { firstName, lastName, email } = params;

  if (existingTrial) {
    // The one retry that does real work. A live trial whose welcome never
    // left gets the welcome, with a fresh password link and the bot token
    // it already has, and the trial clock keeps running from the ledger
    // rather than starting over. Everything else is a used trial.
    if (
      trialWelcomePending(existingTrial, now) &&
      await resendPendingWelcome(supabase, existingTrial, email, now)
    ) {
      return "welcome_resent";
    }
    await sendBcsEmail(email, trialAlreadyUsedEmail({ firstName }));
    return "already_used";
  }

  // An entitlement without a trial row is a member or a former member.
  // A trial on top would overwrite the purchase record, so it doesn't
  // happen, whatever the status says.
  const { data: existingEntitlement } = await supabase
    .from("bcs_entitlements").select("id").eq("email", email).maybeSingle();
  if (existingEntitlement) {
    await sendBcsEmail(email, trialExistingAccountEmail({ firstName }));
    return "existing_account";
  }

  const metadata = {
    source: "trial_signup",
    first_name: firstName,
    last_name: lastName,
    full_name: `${firstName} ${lastName}`,
    setup_completed: true,
    terms_accepted: true,
    terms_accepted_date: now.toISOString(),
  };
  const found = await findAuthUserByEmail(supabase, email);
  const user = found ?? await createAuthUser(supabase, { email, metadata });
  if (found) {
    // An auth user with no entitlement, maybe from an abandoned
    // checkout. Keep whatever name they already gave us, fill the gaps,
    // and don't send them through a setup form they just answered.
    const old = found.user_metadata || {};
    const { error } = await supabase.auth.admin.updateUserById(found.id, {
      user_metadata: {
        ...metadata,
        ...Object.fromEntries(Object.entries(old).filter(([, v]) => v !== null && v !== "")),
        setup_completed: true,
      },
    });
    if (error) throw new Error(error.message || "Unable to update the existing account.");
  }

  const { startedAt, endsAt } = trialWindow(now);
  const granted = [...LIVE_TICKERS];

  // The ledger goes first, because its unique email is the one-trial
  // rule. A racing second request loses here and grants nothing.
  const { data: trialRow, error: trialError } = await supabase.from("bcs_trials").insert({
    email,
    user_id: user.id,
    first_name: firstName,
    last_name: lastName,
    status: "active",
    started_at: startedAt.toISOString(),
    ends_at: endsAt.toISOString(),
    granted_tickers: granted,
  }).select("id").single();
  if (trialError) {
    if (String(trialError.code) === "23505") {
      await sendBcsEmail(email, trialAlreadyUsedEmail({ firstName }));
      return "already_used";
    }
    throw new Error(trialError.message || "Unable to record the trial.");
  }

  await grantTrialAccess(supabase, {
    userId: user.id,
    email,
    startedAt: startedAt.toISOString(),
    endsAt: endsAt.toISOString(),
    granted,
    now,
  });
  // If this send dies, welcome_sent_at stays null and the same form
  // submitted again resends it. The member doesn't lose the trial to a
  // mail outage, and they don't get a second week for it either.
  await sendWelcome(supabase, {
    trialId: trialRow.id,
    userId: user.id,
    email,
    firstName,
    endsAt: endsAt.toISOString(),
    granted,
    now,
  });
  return "started";
}

Deno.serve(async (request) => {
  const origin = checkoutCorsOrigin(request.headers.get("origin"));
  if (origin === false) return json(null, { error: "Origin not allowed." }, 403);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== "POST") return json(origin, { error: "Method not allowed." }, 405);

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return json(origin, { error: "Expected application/json." }, 415);
    }
    const raw = await request.text();
    if (raw.length > 1024) return json(origin, { error: "Request too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(origin, { error: "Body isn't valid JSON." }, 400);
    }
    const validated = validateTrialSignupBody(body);
    if (!validated.ok) return json(origin, { error: validated.error }, validated.status);

    const supabase = getSupabaseAdmin();
    const now = new Date();
    // Read before the limits, because a welcome that never left changes
    // which limits this try spends against. The response below doesn't
    // change with it: generic either way, truth in the inbox.
    const existingTrial = await loadTrial(supabase, validated.email);
    if (
      await overLimit(supabase, await hashIp(clientIp(request)), validated.email, now, {
        pendingWelcome: trialWelcomePending(existingTrial, now),
      })
    ) {
      return json(origin, {
        error: "That's a lot of tries in a short window. Wait a bit, or email support@bcs.ad.",
      }, 429);
    }
    const outcome = await startTrial(supabase, validated, now, existingTrial);
    console.log("trial-signup", { outcome });
    return json(origin, GENERIC);
  } catch (error) {
    console.error("trial-signup failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return json(origin, {
      error: "The trial couldn't start just now. Try again in a moment, or email support@bcs.ad.",
    }, 500);
  }
});
