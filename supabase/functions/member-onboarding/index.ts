import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { corsHeaders, mergeCors } from "../_shared/cors.ts";
import { isEntitlementBlocked, vigilSelectionDecision } from "../_shared/entitlements.ts";
import { kickFromGrantedChannels } from "../_shared/telegram.ts";
import { kickMemberChannels, notifyMemberOnTelegram } from "../_shared/kick-member.ts";
import { channelsToClose, isTrialEntitlement, trialDaysLeft, trialExpired } from "../_shared/trial.ts";
import { sendBcsEmail, trialConvertedEmail } from "../_shared/trial-email.ts";
import { LIVE_TICKERS, normalizeChannelTicker, normalizeLiveTicker, SIGNUM_TICKERS } from "../_shared/tickers.ts";

const ENTITLEMENT_STATUS = {
  ACTIVE: "active",
  PENDING: "pending_channel_selection",
  FAILED: "provisioning_failed",
  REVOKED: "revoked",
};

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required env ${name}`);
  }
  return value;
}

function getSupabaseAdmin() {
  return createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

/** Prefer anon key for getUser(JWT); service-role client can mis-validate user tokens on some setups. */
function createJwtValidationClient(): ReturnType<typeof createClient> {
  const url = requireEnv("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const key = (anonKey && anonKey.trim()) || requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function normalizeEmail(value: string) {
  return String(value || "").trim().toLowerCase();
}

/** Escape a value for ilike. An email is full of underscores, and an
 *  unescaped underscore matches any character, so a@example.com style
 *  addresses could relink somebody else's orphaned entitlement. */
function escapeIlike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function fetchUserFromAdminWithRetries(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
) {
  const waitMs = [0, 150, 400];
  for (let i = 0; i < waitMs.length; i++) {
    if (waitMs[i] > 0) {
      await new Promise((r) => setTimeout(r, waitMs[i]));
    }
    try {
      const { data: adminData, error: adminError } = await supabaseAdmin.auth.admin.getUserById(userId);
      if (!adminError && adminData?.user) {
        return adminData.user;
      }
      console.warn(`member-onboarding: getUserById attempt ${i + 1}`, adminError?.message);
    } catch (err) {
      console.warn(`member-onboarding: getUserById threw attempt ${i + 1}`, err);
    }
  }
  return null;
}

/**
 * Validate JWT, then load user from Auth admin API so user_metadata is always
 * current. auth.getUser(jwt) often reflects stale JWT claims right after
 * admin.updateUserById — which caused dashboard to think setup is incomplete.
 */
async function getValidatedUserWithFreshMetadata(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  token: string,
) {
  const jwtClient = createJwtValidationClient();
  const { data, error } = await jwtClient.auth.getUser(token);
  if (error || !data?.user) {
    throw new Error(error?.message || "Invalid or expired session.");
  }
  const userId = data.user.id;
  const fromAdmin = await fetchUserFromAdminWithRetries(supabaseAdmin, userId);
  if (fromAdmin) {
    return fromAdmin;
  }
  console.warn("member-onboarding: all admin.getUserById attempts failed; using JWT user (metadata may be stale)");
  return data.user;
}

async function loadEntitlementState(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
  email: string,
) {
  const { data: entitlement } = await supabase
    .from("bcs_entitlements")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (entitlement) {
    return entitlement;
  }

  const normalizedEmail = normalizeEmail(email);
  if (normalizedEmail) {
    const { data: byEmail } = await supabase
      .from("bcs_entitlements")
      .select("*")
      .ilike("email", escapeIlike(normalizedEmail))
      .maybeSingle();

    if (!byEmail) {
      return null;
    }

    if (byEmail.user_id == null || String(byEmail.user_id) === String(userId)) {
      return byEmail;
    }

    /* Row belongs to a user_id that no longer exists in Auth (e.g. Firebase UID after migration). Re-link to this session's user. */
    const staleId = String(byEmail.user_id || "").trim();
    const otherStillInAuth = staleId
      ? await fetchUserFromAdminWithRetries(supabase, staleId)
      : null;
    if (otherStillInAuth) {
      return null;
    }

    const now = new Date().toISOString();
    const { error: upErr } = await supabase
      .from("bcs_entitlements")
      .update({
        user_id: userId,
        email: normalizedEmail,
        updated_at: now,
      })
      .eq("id", byEmail.id);
    if (upErr) {
      console.warn("member-onboarding: relink entitlement failed", upErr.message);
      return null;
    }

    const relinkPlan = String(byEmail.plan || byEmail.plan_key || "").toLowerCase();
    const tickers = relinkPlan === "full" || relinkPlan === "oculus"
      ? [...LIVE_TICKERS]
      : relinkPlan === "bundle"
        ? [...SIGNUM_TICKERS]
        : Array.isArray(byEmail.allowed_tickers)
        ? byEmail.allowed_tickers.map((t: string) => normalizeChannelTicker(t)).filter(Boolean)
        : [];
    const { error: caErr } = await supabase.from("bcs_channel_access").upsert(
      {
        user_id: userId,
        entitlement_status: String(byEmail.entitlement_status || ENTITLEMENT_STATUS.ACTIVE),
        telegram_channels: tickers,
        updated_at: now,
      },
      { onConflict: "user_id" },
    );
    if (caErr) {
      console.warn("member-onboarding: relink channel_access failed", caErr.message);
    }

    return { ...byEmail, user_id: userId, email: normalizedEmail };
  }

  return null;
}

/**
 * Which channels this member holds, and nothing a browser could forward.
 * The dashboard only ever read inviteUrl as a yes-or-no availability flag,
 * but the shared link itself still rode along in every state response.
 * Real invites are single-use and the bot mints them in Telegram, where
 * the member's identity is known; `access` is the flag the dashboard
 * already accepts.
 */
function buildTelegramChannels(allowedTickers: string[]) {
  return allowedTickers.map((ticker) => ({
    ticker,
    label: `${ticker} Telegram`,
    access: true,
  }));
}

function isTruthySetupCompleted(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

function mapProfileFromMetadata(metadata: Record<string, any> = {}) {
  return {
    firstName: String(metadata.first_name ?? metadata.firstName ?? "").trim(),
    lastName: String(metadata.last_name ?? metadata.lastName ?? "").trim(),
    phone: String(metadata.phone ?? "").trim(),
    tradingExperience: String(metadata.trading_experience ?? metadata.tradingExperience ?? "").trim(),
    primaryInterest: String(metadata.primary_interest ?? metadata.primaryInterest ?? "").trim(),
    setupCompleted: isTruthySetupCompleted(metadata.setup_completed),
    avatarUrl: String(metadata.avatar_url ?? metadata.avatarUrl ?? "").trim(),
    avatarPosY: (() => {
      const raw = metadata.avatar_pos_y ?? metadata.avatarPosY;
      const n = typeof raw === "number" ? raw : parseFloat(String(raw ?? ""));
      if (!Number.isFinite(n)) return 35;
      return Math.max(0, Math.min(100, Math.round(n)));
    })(),
  };
}

function mergeMetadata(existing: Record<string, any>, updates: Record<string, any>) {
  return {
    ...existing,
    ...updates,
  };
}

/**
 * Kick the channels a staff-reset pick is leaving, before the new engine
 * sticks. A failed kick aborts the switch: letting it through would hand
 * one seat two channels and leave only a log line to notice it by. The
 * member can retry, and support sees the audit row either way. Members
 * who never linked Telegram have nothing to kick.
 */
async function kickPreviousChannels(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
  previousTickers: string[],
) {
  if (!previousTickers.length) return;
  const { data: link } = await supabase
    .from("bcs_telegram_links")
    .select("telegram_user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!link?.telegram_user_id) return;

  const { failures } = await kickFromGrantedChannels(
    previousTickers,
    Number(link.telegram_user_id),
    async (result) => {
      await supabase.from("bcs_telegram_actions").insert({
        user_id: userId,
        telegram_user_id: link.telegram_user_id,
        ticker: result.ticker,
        action: "kick",
        status: result.ok ? "ok" : "error",
        reason: "vigil_channel_change",
        detail: result.ok ? {} : { description: result.description ?? null },
      });
    },
  );
  if (failures.length) {
    throw new Error(
      "We couldn't close your previous Telegram channel, so nothing changed. Contact support@bcs.ad and we'll finish the switch.",
    );
  }
}

async function updateSingleChannelSelection(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  params: {
    userId: string;
    email: string;
    selectedTicker: string;
    entitlement: Record<string, any> | null;
  },
) {
  // A fresh selection names a live engine or it fails loudly here,
  // rather than storing a shadow ticker the dashboard then hides.
  const ticker = normalizeLiveTicker(params.selectedTicker);
  if (!ticker) {
    throw new Error("A supported ticker is required to unlock single-channel access.");
  }

  // One pick per seat. A member who already holds an engine doesn't get
  // to rotate through the fleet collecting invites; staff reopen the
  // pick from admin by setting the member back to pending.
  const decision = vigilSelectionDecision(params.entitlement, ticker);
  if (decision.action === "reject") {
    throw new Error(
      `Your Vigil seat is set to ${decision.previousTickers.join(", ")}. Contact support@bcs.ad if you want to switch engines.`,
    );
  }
  if (decision.action === "noop") return null;
  await kickPreviousChannels(
    supabase,
    params.userId,
    decision.previousTickers.filter((t) => t !== ticker),
  );

  // A trial member who bought Vigil still sits in eleven channels,
  // because fulfillment couldn't know which ten to close before this
  // pick. The ledger snapshot remembers them; the entitlement row,
  // overwritten at purchase, doesn't. The ten close before the pick
  // sticks, and a failed kick aborts the same way a staff-reset switch
  // does, so one seat never quietly keeps the fleet.
  const { data: trial } = await supabase.from("bcs_trials").select("*")
    .eq("email", normalizeEmail(params.email)).maybeSingle();
  const trialOpen = trial && trial.status === "converted" &&
    trial.converted_plan === "single" && !trial.kick_result;
  const trialGranted: string[] = trialOpen && Array.isArray(trial.granted_tickers)
    ? trial.granted_tickers
    : [];
  const trialClosed = channelsToClose(trialGranted, [ticker]);
  let trialKick = null;
  if (trialClosed.length) {
    trialKick = await kickMemberChannels(supabase, {
      userId: params.userId,
      email: params.email,
      tickers: trialClosed,
      reason: "trial_vigil_pick",
    });
    if (trialKick.failures.length) {
      throw new Error(
        "We couldn't close your trial channels, so nothing changed yet. Contact support@bcs.ad and we'll finish it.",
      );
    }
  }

  const now = new Date().toISOString();
  const allowedTickers = [ticker];

  const entitlementPayload = {
    allowed_ticker: ticker,
    allowed_tickers: allowedTickers,
    entitlement_status: ENTITLEMENT_STATUS.ACTIVE,
    fulfillment_status: ENTITLEMENT_STATUS.ACTIVE,
    plan: "single",
    plan_key: "single",
    updated_at: now,
  };

  if (params.entitlement?.id) {
    const { error } = await supabase
      .from("bcs_entitlements")
      .update(entitlementPayload)
      .eq("id", params.entitlement.id);
    if (error) {
      throw new Error(error.message || "Unable to update entitlement.");
    }
  } else {
    const insertPayload = {
      user_id: params.userId,
      email: params.email,
      product_key: "single_channel",
      plan: "single",
      plan_key: "single",
      allowed_ticker: ticker,
      allowed_tickers: allowedTickers,
      entitlement_status: ENTITLEMENT_STATUS.ACTIVE,
      fulfillment_status: ENTITLEMENT_STATUS.ACTIVE,
      updated_at: now,
    };
    const { error } = await supabase.from("bcs_entitlements").upsert(insertPayload, { onConflict: "user_id" });
    if (error) {
      throw new Error(error.message || "Unable to upsert entitlement.");
    }
  }

  const { error: accessError } = await supabase.from("bcs_channel_access").upsert({
    user_id: params.userId,
    entitlement_status: ENTITLEMENT_STATUS.ACTIVE,
    telegram_channels: allowedTickers,
    updated_at: now,
  }, { onConflict: "user_id" });

  if (accessError) {
    throw new Error(accessError.message || "Unable to update channel access.");
  }

  if (!trialOpen) return null;
  await supabase.from("bcs_trials").update({
    kick_result: {
      reason: "trial_vigil_pick",
      at: now,
      granted: trialGranted,
      closed: trialClosed,
      ...(trialKick ?? { kicked: [], failures: [] }),
    },
    updated_at: now,
  }).eq("id", trial.id);
  const firstName = String(trial.first_name || "").trim() || "there";
  // The pick has stuck by now. A mail failure must not tell the member
  // it didn't, so these two notes are best-effort and the dashboard
  // response below carries the same news.
  try {
    await sendBcsEmail(params.email, trialConvertedEmail({
      firstName,
      planName: "Vigil",
      keeping: [ticker],
      closed: trialClosed,
    }));
  } catch (error) {
    console.error("trial vigil email failed", error);
  }
  await notifyMemberOnTelegram(
    supabase,
    params.userId,
    params.email,
    `${ticker} it is. Your trial carried every live engine and Vigil carries one, so I've closed the other ten here on purpose: ${trialClosed.join(", ")}. Message me any time and I'll walk you into ${ticker} if you aren't already in.`,
  );
  return { keeping: ticker, closed: trialClosed };
}

function buildStateResponse({
  authUser,
  entitlement,
}: {
  authUser: any;
  entitlement: Record<string, any> | null;
}) {
  const metadataProfile = mapProfileFromMetadata(authUser.user_metadata || {});
  const entitlementStatus = String(entitlement?.entitlement_status || "").toLowerCase();
  const plan = String(entitlement?.plan || entitlement?.plan_key || "").toLowerCase();
  const allowedTicker = normalizeChannelTicker(entitlement?.allowed_ticker || "");
  let allowedTickers = Array.isArray(entitlement?.allowed_tickers)
    ? entitlement!.allowed_tickers.map((t: string) => normalizeChannelTicker(t)).filter(Boolean)
    : (allowedTicker ? [allowedTicker] : []);

  // Signum is what the plan says today, not what a row stored before the
  // MSFT swap. Comp and test bundle rows still carry NVDA, and trusting
  // them here would keep the dashboard and the invite list on the old six.
  if (plan === "bundle") {
    allowedTickers = [...SIGNUM_TICKERS];
  } else if (plan === "full" || plan === "oculus") {
    // Oculus tracks the live fleet, so a stored row can't keep a demoted
    // engine or miss a newly promoted one.
    allowedTickers = [...LIVE_TICKERS];
  }

  const accessRevoked = isEntitlementBlocked(entitlementStatus);
  // A trial is plan "full" with dates. The dashboard labels it Trial,
  // never Oculus, and an ended trial hands out no channels even if the
  // expiry job hasn't run yet.
  const trial = isTrialEntitlement(entitlement)
    ? {
      isTrial: true,
      startedAt: entitlement!.trial_started_at ?? null,
      endsAt: entitlement!.trial_ends_at,
      daysLeft: trialDaysLeft(entitlement),
      expired: trialExpired(entitlement),
    }
    : { isTrial: false, startedAt: null, endsAt: null, daysLeft: 0, expired: false };
  if (trial.expired) allowedTickers = [];

  // A revoked member keeps their plan record for history but loses all channel
  // access: no Telegram invite links are handed out by the dashboard.
  // The entitlement is the purchase, so it decides. A channel-access row
  // used to override it for single plans, which meant a stale row could
  // keep showing, and handing out, a channel nobody had paid for lately.
  const telegramChannels = accessRevoked ? [] : buildTelegramChannels(allowedTickers);

  const pendingTickerSelection = !accessRevoked && plan === "single" && (entitlementStatus === ENTITLEMENT_STATUS.PENDING || (!allowedTicker && !allowedTickers.length));

  return {
    profile: {
      ...metadataProfile,
      email: authUser.email,
    },
    entitlement: entitlement || null,
    plan,
    allowedTicker,
    allowedTickers,
    entitlementStatus,
    accessRevoked,
    pendingTickerSelection,
    setupCompleted: metadataProfile.setupCompleted,
    telegramChannels,
    // The canonical trial shape. The dashboard and the account page
    // read this object, not columns off the raw entitlement row, so a
    // schema rename can't silently turn a trial into Oculus again.
    trial,
    // Cheap aliases for anything older that already asks by column name.
    trial_started_at: trial.startedAt,
    trial_ends_at: trial.endsAt,
  };
}

async function handleAction(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  authUser: any,
  body: Record<string, any>,
) {
  const action = String(body?.action || "fetch_state").toLowerCase();
  const entitlement = await loadEntitlementState(supabase, authUser.id, authUser.email || "");

  if (action === "complete_setup") {
    if (isEntitlementBlocked(entitlement?.entitlement_status)) {
      throw new Error("This account is inactive. Contact support@bcs.ad if you need help.");
    }

    const profileInput = body?.profile || {};
    const firstName = String(profileInput.firstName || profileInput.first_name || "").trim();
    const lastName = String(profileInput.lastName || profileInput.last_name || "").trim();
    if (!firstName || !lastName) {
      throw new Error("First and last name are required.");
    }

    const metadata = mergeMetadata(authUser.user_metadata || {}, {
      first_name: firstName,
      last_name: lastName,
      phone: String(profileInput.phone || "").trim(),
      trading_experience: String(profileInput.tradingExperience || "").trim(),
      primary_interest: String(profileInput.primaryInterest || "").trim(),
      setup_completed: true,
      terms_accepted: true,
      terms_accepted_date: new Date().toISOString(),
    });

    const { error: updateError } = await supabase.auth.admin.updateUserById(authUser.id, {
      user_metadata: metadata,
    });
    if (updateError) {
      throw new Error(updateError.message || "Unable to save profile.");
    }

    let trialConversion = null;
    if (body.selectedTicker && (entitlement?.plan === "single" || entitlement?.plan_key === "single")) {
      trialConversion = await updateSingleChannelSelection(supabase, {
        userId: authUser.id,
        email: authUser.email || "",
        selectedTicker: body.selectedTicker,
        entitlement,
      });
    }

    const refreshedEntitlement = await loadEntitlementState(supabase, authUser.id, authUser.email || "");

    return {
      ...buildStateResponse({
        authUser: { ...authUser, user_metadata: metadata },
        entitlement: refreshedEntitlement,
      }),
      // So the dashboard can say it plainly: ten trial channels closed,
      // on purpose, because Vigil is one engine.
      trialConversion,
    };
  }

  if (action === "get_telegram_link") {
    // Mint (or reuse) the deep-link the member opens to connect their Telegram
    // identity to their account: t.me/<bot>?start=<token>. Pressing Start lets
    // the telegram-bot function record their telegram_user_id, which is what we
    // ban on revocation.
    const botUsername = String(Deno.env.get("TELEGRAM_SUPPORT_BOT_USERNAME") || "").trim();

    const { data: existing } = await supabase
      .from("bcs_telegram_links")
      .select("*")
      .eq("user_id", authUser.id)
      .maybeSingle();

    let link = existing;
    if (!link) {
      const token = crypto.randomUUID().replace(/-/g, "");
      const { data: created, error: createError } = await supabase
        .from("bcs_telegram_links")
        .insert({
          user_id: authUser.id,
          email: normalizeEmail(authUser.email || ""),
          link_token: token,
        })
        .select("*")
        .single();
      if (createError) {
        throw new Error(createError.message || "Unable to create Telegram link token.");
      }
      link = created;
    }

    return {
      telegramConnect: {
        status: link.status || "pending",
        username: link.telegram_username || null,
        linked: link.status === "linked",
        deepLink: botUsername ? `https://t.me/${botUsername}?start=${link.link_token}` : "",
      },
    };
  }

  return buildStateResponse({ authUser, entitlement });
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: mergeCors({ "Content-Type": "application/json" }),
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (!token) {
      return jsonResponse({ error: "Missing Authorization header." }, 401);
    }

    const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
    const supabase = getSupabaseAdmin();
    const authUser = await getValidatedUserWithFreshMetadata(supabase, token);
    const payload = await handleAction(supabase, authUser, body || {});

    return jsonResponse({ data: payload }, 200);
  } catch (error) {
    console.error("member-onboarding error", error);
    const message = error instanceof Error ? error.message : String(error || "Server error");
    return jsonResponse({ error: message }, 400);
  }
});
