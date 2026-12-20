import { createClient } from "npm:@supabase/supabase-js@2.57.4";

import { entitledTickers } from "../_shared/entitlements.ts";
import {
  answerCallbackQuery,
  approveJoinRequest,
  declineJoinRequest,
  editMessageText,
  getChannelChatIds,
  getChatMember,
  type InlineKeyboard,
  mintInviteLink,
  sendMessage,
  tickerForChatId,
} from "../_shared/telegram.ts";
import {
  formatTrialEnd,
  isTrialEntitlement,
  normalizeEmail,
  trialDaysLeft,
  trialExpired,
} from "../_shared/trial.ts";

/**
 * Telegram bot webhook.
 *
 * Identity linking is the whole point: to kick a specific member later, we need
 * their numeric telegram_user_id. We capture it here. The member opens
 *   t.me/<bot>?start=<token>
 * (the token comes from the dashboard "Connect Telegram" button or the trial
 * welcome email). Pressing Start sends "/start <token>" to the bot with
 * their user id, which we store against their account.
 *
 * Secure this endpoint by setting a secret when you register the webhook:
 *   setWebhook(url, secret_token=...)
 * Telegram then sends it back in the X-Telegram-Bot-Api-Secret-Token header.
 * The default allowed_updates already covers message and callback_query, so
 * the walkthrough buttons need no webhook change. chat_member updates are
 * not in the default set, and this bot doesn't need them: it asks Telegram
 * with getChatMember instead of waiting to be told.
 *
 * Once the identity is stored, the bot walks the member through their
 * channels one at a time in a single message it keeps editing. The old flow
 * dumped every invite link at once, which for an eleven-engine trial is a
 * wall nobody taps through, and it had no idea which joins actually
 * happened. Now each channel gets a fresh single-use link (the link stays
 * the door), "I've joined" is checked against Telegram itself, and
 * "Skip for now" keeps one stubborn channel from blocking the rest.
 * Progress lives in bcs_telegram_links.onboarding_state, and any message
 * from a linked member re-checks real membership and picks up where they
 * left off.
 *
 * Trials get two extra rules here. The greeting says plainly that it's a
 * trial, how many days are left, and when it ends. And one trial per
 * Telegram account: bcs_trials.telegram_user_id is claimed before linking
 * or minting anything, so a second trial email can't reuse the same
 * Telegram identity. Paid members never hit that check.
 *
 * Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_SUPPORT_BOT_TOKEN,
 * TELEGRAM_WEBHOOK_SECRET, TELEGRAM_CHAT_ID_<TICKER>.
 */

const PRICING_URL = "https://pricing.bcs.ad";

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function getSupabaseAdmin() {
  return createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

type Supa = ReturnType<typeof getSupabaseAdmin>;
type Row = Record<string, any>;

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function loadEntitlement(supabase: Supa, userId: string | null, email: string | null) {
  if (userId) {
    const { data } = await supabase.from("bcs_entitlements").select("*").eq("user_id", userId).maybeSingle();
    if (data) return data;
  }
  if (email) {
    const { data } = await supabase.from("bcs_entitlements").select("*").eq("email", email).maybeSingle();
    if (data) return data;
  }
  return null;
}

async function logAction(supabase: Supa, row: Row) {
  await supabase.from("bcs_telegram_actions").insert(row);
}

// ---------------------------------------------------------------------------
// Walkthrough state
// ---------------------------------------------------------------------------

interface OnboardingState {
  joined: string[];
  skipped: string[];
  current: string | null;
  updated_at: string;
}

function readState(link: Row, entitled: string[]): OnboardingState {
  const raw = (link.onboarding_state ?? {}) as Row;
  const keep = (value: unknown) =>
    Array.isArray(value)
      ? [...new Set(value.map((t) => String(t).toUpperCase()).filter((t) => entitled.includes(t)))]
      : [];
  const joined = keep(raw.joined);
  const skipped = keep(raw.skipped).filter((t) => !joined.includes(t));
  return { joined, skipped, current: null, updated_at: new Date().toISOString() };
}

/** The next channel is always derived, never trusted from storage or from a
 *  button. A stale state row or a forged callback can't point the bot at a
 *  channel this entitlement doesn't cover. */
function nextCurrent(state: OnboardingState, entitled: string[]): string | null {
  return entitled.find((t) => !state.joined.includes(t) && !state.skipped.includes(t)) ?? null;
}

async function saveState(supabase: Supa, link: Row, state: OnboardingState, entitled: string[]) {
  state.current = nextCurrent(state, entitled);
  state.updated_at = new Date().toISOString();
  link.onboarding_state = state;
  await supabase
    .from("bcs_telegram_links")
    .update({ onboarding_state: state, updated_at: state.updated_at })
    .eq("id", link.id);
}

/** Ask Telegram who is really in what. Runs on connect and on every resume,
 *  so a channel the member joined (or left) outside this conversation is
 *  reflected instead of the bot insisting on its own notes. */
async function recheckMembership(
  telegramUserId: number,
  state: OnboardingState,
  entitled: string[],
): Promise<OnboardingState> {
  const chatIds = getChannelChatIds();
  const joined: string[] = [];
  for (const ticker of entitled) {
    const member = await getChatMember(chatIds[ticker] ?? "", telegramUserId);
    if (member.inChannel) joined.push(ticker);
  }
  return {
    joined,
    skipped: state.skipped.filter((t) => !joined.includes(t)),
    current: null,
    updated_at: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Copy
// ---------------------------------------------------------------------------

function trialLine(entitlement: Row): string {
  const days = trialDaysLeft(entitlement, new Date());
  const dayWord = days === 1 ? "1 day" : `${days} days`;
  const ends = formatTrialEnd(entitlement.trial_ends_at);
  return `This is your free trial, and you have ${dayWord} left. It ends ${ends}, and then the channels and dashboard close unless you check out to keep them. There's no card on file, so nothing charges on its own.`;
}

function greeting(entitlement: Row | null, firstName: string, entitled: string[]): string {
  const hello = firstName ? `Hey ${escapeHtml(firstName)}, you're in.` : "You're in.";
  const count = entitled.length === 1
    ? "You have one signal channel to join"
    : `You have ${entitled.length} signal channels to join`;
  const lines = [`${hello} ${count}, and I'll take you through them one at a time.`];
  if (entitlement && isTrialEntitlement(entitlement)) lines.push(trialLine(entitlement));
  return lines.join("\n\n");
}

function progressLine(state: OnboardingState, entitled: string[]): string {
  return `<b>${state.joined.length} of ${entitled.length} in</b>`;
}

const EXPIRED_MESSAGE =
  `Your free trial has ended, so the signal channels and the dashboard are closed for now. Nothing was charged, because there was never a card on file.\n\nIf you want the signals back, pick a founding tier here and I'll walk you back into your channels as soon as checkout finishes:\n${PRICING_URL}`;

// ---------------------------------------------------------------------------
// Rendering one step
// ---------------------------------------------------------------------------

interface Step {
  text: string;
  keyboard?: InlineKeyboard;
}

/**
 * Build the message for wherever the member is. A fresh single-use link is
 * minted on every render of a channel, because the old one may be spent or
 * past its day by the time they come back. A mint failure names the channel,
 * lands in bcs_telegram_actions, and still offers skip, instead of handing
 * over a shorter list in silence.
 */
async function renderStep(
  supabase: Supa,
  link: Row,
  telegramUserId: number,
  state: OnboardingState,
  entitled: string[],
  opts: { intro?: string; note?: string; reason: string },
): Promise<Step> {
  const head = [opts.intro, opts.note].filter(Boolean).join("\n\n");
  const current = nextCurrent(state, entitled);

  if (!current) {
    const joined = state.joined.length
      ? `You're in: ${state.joined.join(", ")}.`
      : "You haven't joined any channels yet.";
    if (state.skipped.length) {
      return {
        text: [head, progressLine(state, entitled), joined,
          `Still open whenever you want them: ${state.skipped.join(", ")}. Tap below, or just message me any time and we'll finish them then.`]
          .filter(Boolean).join("\n\n"),
        keyboard: { inline_keyboard: [[{ text: "Add the ones I skipped", callback_data: "ob:skipped" }]] },
      };
    }
    return {
      text: [head, progressLine(state, entitled),
        `That's everything. ${joined} Signals land in those channels during market hours, and your dashboard has the history and levels behind them. Message me here any time and I'll check your channels again.`]
        .filter(Boolean).join("\n\n"),
    };
  }

  const minted = await mintInviteLink(getChannelChatIds()[current] ?? "", current);
  await logAction(supabase, {
    user_id: link.user_id,
    telegram_user_id: telegramUserId,
    ticker: current,
    action: "invite",
    status: minted.ok ? "ok" : "error",
    reason: opts.reason,
    ...(minted.ok ? {} : { detail: { description: minted.description ?? null } }),
  });
  if (!minted.ok || !minted.url) {
    console.error(`telegram invite FAILED ticker=${current}: ${minted.description ?? "unknown"}`);
    return {
      text: [head, progressLine(state, entitled),
        `I couldn't create your ${current} link just now. That one is on us, not your account. You can try again, skip it and keep going, or message @BCSSupport and we'll get you in.`]
        .filter(Boolean).join("\n\n"),
      keyboard: {
        inline_keyboard: [[
          { text: "Try again", callback_data: `ob:retry:${current}` },
          { text: "Skip for now", callback_data: `ob:skip:${current}` },
        ]],
      },
    };
  }

  return {
    text: [head, progressLine(state, entitled),
      `Next up: <b>${current} signals</b>. Tap Join, hit Join Channel in Telegram, then come back here and tap I've joined. The link works once and expires in a day, and I'll make a fresh one any time you need it.`]
      .filter(Boolean).join("\n\n"),
    keyboard: {
      inline_keyboard: [
        [{ text: `Join ${current} signals`, url: minted.url }],
        [
          { text: "I've joined", callback_data: `ob:joined:${current}` },
          { text: "Skip for now", callback_data: `ob:skip:${current}` },
        ],
      ],
    },
  };
}

/** Edit the walkthrough message when we have one, send fresh when Telegram
 *  won't edit it (too old, deleted, or nothing changed). */
async function showStep(chatId: number, messageId: number | null, step: Step) {
  if (messageId) {
    const edited = await editMessageText(chatId, messageId, step.text, step.keyboard);
    if (edited.ok) return;
  }
  await sendMessage(chatId, step.text, step.keyboard);
}

/**
 * Shared entry for connect, resume, and callbacks. Returns null after it has
 * already told the member why there's no walkthrough: an expired trial gets
 * the way back, not a silent dead end.
 */
async function loadWalkthrough(supabase: Supa, link: Row) {
  const entitlement = await loadEntitlement(supabase, link.user_id, link.email);
  if (entitlement && isTrialEntitlement(entitlement) && trialExpired(entitlement, new Date())) {
    return { kind: "expired" as const, entitlement, entitled: [] as string[] };
  }
  const entitled = entitledTickers(entitlement);
  if (!entitled.length) return { kind: "none" as const, entitlement, entitled };
  return { kind: "ok" as const, entitlement, entitled };
}

async function resume(
  supabase: Supa,
  link: Row,
  telegramUserId: number,
  opts: { intro?: string; reason: string },
) {
  const loaded = await loadWalkthrough(supabase, link);
  if (loaded.kind === "expired") {
    await sendMessage(telegramUserId, EXPIRED_MESSAGE);
    return;
  }
  if (loaded.kind === "none") {
    await sendMessage(telegramUserId, "Your account is connected. Once your channel access is active you'll get your join links here.");
    return;
  }
  const state = await recheckMembership(
    telegramUserId,
    readState(link, loaded.entitled),
    loaded.entitled,
  );
  await saveState(supabase, link, state, loaded.entitled);
  const step = await renderStep(supabase, link, telegramUserId, state, loaded.entitled, opts);
  await sendMessage(telegramUserId, step.text, step.keyboard);
}

// ---------------------------------------------------------------------------
// Trial claim
// ---------------------------------------------------------------------------

/**
 * One trial per Telegram account, claimed before linking or minting.
 * Refuses when this Telegram identity already ran a trial under another
 * email, and when this trial is already connected to a different Telegram
 * account, which is the sharing case. The conditional update plus the
 * unique constraint close the race between two simultaneous connects.
 */
async function claimTrialTelegram(
  supabase: Supa,
  link: Row,
  telegramUserId: number,
): Promise<{ ok: boolean; firstName?: string }> {
  const email = normalizeEmail(link.email ?? "");
  const { data: byTelegram } = await supabase
    .from("bcs_trials").select("*").eq("telegram_user_id", telegramUserId).maybeSingle();
  if (byTelegram && normalizeEmail(byTelegram.email ?? "") !== email) return { ok: false };

  const { data: own } = await supabase
    .from("bcs_trials").select("*").eq("email", email).maybeSingle();
  if (!own) {
    // A trial entitlement with no ledger row is our data problem, and the
    // telegram-side check above already passed. Log it loudly and let the
    // member in rather than punishing them for it.
    console.error(`trial entitlement without bcs_trials row user=${link.user_id ?? "unknown"}`);
    return { ok: true };
  }
  if (own.telegram_user_id && Number(own.telegram_user_id) !== telegramUserId) return { ok: false };
  if (!own.telegram_user_id) {
    const { error } = await supabase
      .from("bcs_trials")
      .update({ telegram_user_id: telegramUserId, updated_at: new Date().toISOString() })
      .eq("id", own.id)
      .is("telegram_user_id", null);
    if (error) {
      console.error(`trial telegram claim FAILED: ${error.message ?? error.code ?? "unknown"}`);
      return { ok: false };
    }
  }
  return { ok: true, firstName: String(own.first_name ?? "").trim() };
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------

async function handleStart(supabase: Supa, token: string, from: Row) {
  const telegramUserId = Number(from.id);
  const { data: link } = await supabase
    .from("bcs_telegram_links")
    .select("*")
    .eq("link_token", token)
    .maybeSingle();

  if (!link) {
    await sendMessage(telegramUserId, "This connect link is invalid or expired. Open your dashboard and tap <b>Connect Telegram</b> again.");
    return;
  }

  const entitlement = await loadEntitlement(supabase, link.user_id, link.email);
  let firstName = String(from.first_name ?? "").trim();

  if (entitlement && isTrialEntitlement(entitlement)) {
    if (trialExpired(entitlement, new Date())) {
      await sendMessage(telegramUserId, EXPIRED_MESSAGE);
      return;
    }
    const claim = await claimTrialTelegram(supabase, link, telegramUserId);
    if (!claim.ok) {
      await sendMessage(telegramUserId,
        `I can't connect this trial here, because a free trial runs once per person and this Telegram account (or this trial) is already connected to one. If that's a mistake, message @BCSSupport and we'll sort it out.\n\nThe founding tiers are open either way:\n${PRICING_URL}`);
      return;
    }
    if (claim.firstName) firstName = claim.firstName;
  }

  const now = new Date().toISOString();
  const username = typeof from.username === "string" && from.username.trim()
    ? from.username.trim()
    : null;

  // Always refresh identity on connect/relink, since usernames change. The
  // update can fail on the unique telegram_user_id when this Telegram
  // account is already linked to a different member row, and that error
  // used to go unchecked while invites went out anyway.
  const { error: linkError } = await supabase
    .from("bcs_telegram_links")
    .update({
      telegram_user_id: telegramUserId,
      telegram_username: username,
      status: "linked",
      linked_at: link.linked_at || now,
      updated_at: now,
    })
    .eq("id", link.id);
  if (linkError) {
    console.error(`telegram link FAILED: ${linkError.message ?? linkError.code ?? "unknown"}`);
    await sendMessage(telegramUserId,
      "This Telegram account is already connected to a different Blue Chip Signals account, so I can't link it here too. Message @BCSSupport and we'll get the right account connected.");
    return;
  }

  await logAction(supabase, {
    user_id: link.user_id,
    telegram_user_id: telegramUserId,
    action: "link",
    status: "ok",
    reason: "deep_link_start",
  });

  const entitled = entitledTickers(entitlement);
  await resume(supabase, link, telegramUserId, {
    intro: entitled.length ? greeting(entitlement, firstName, entitled) : undefined,
    reason: "deep_link_start",
  });
}

async function handleMessage(supabase: Supa, from: Row) {
  const telegramUserId = Number(from.id);
  const { data: link } = await supabase
    .from("bcs_telegram_links").select("*").eq("telegram_user_id", telegramUserId).maybeSingle();
  if (!link) {
    await sendMessage(telegramUserId, "Welcome to Blue Chip Signals. Open your dashboard and tap <b>Connect Telegram</b> to link your account, and I'll walk you into your channels from here.");
    return;
  }
  const loaded = await loadWalkthrough(supabase, link);
  const intro = loaded.kind === "ok" && loaded.entitlement && isTrialEntitlement(loaded.entitlement)
    ? trialLine(loaded.entitlement)
    : undefined;
  await resume(supabase, link, telegramUserId, { intro, reason: "resume" });
}

async function handleCallback(supabase: Supa, callback: Row) {
  const telegramUserId = Number(callback.from?.id);
  const callbackId = String(callback.id ?? "");
  const messageId = Number(callback.message?.message_id ?? 0) || null;
  const chatId = Number(callback.message?.chat?.id ?? telegramUserId);
  const [prefix, action, tickerRaw] = String(callback.data ?? "").split(":");
  if (prefix !== "ob" || !telegramUserId) {
    if (callbackId) await answerCallbackQuery(callbackId);
    return;
  }

  const { data: link } = await supabase
    .from("bcs_telegram_links").select("*").eq("telegram_user_id", telegramUserId).maybeSingle();
  if (!link) {
    await answerCallbackQuery(callbackId, "Connect Telegram from your dashboard first.", true);
    return;
  }

  const loaded = await loadWalkthrough(supabase, link);
  if (loaded.kind !== "ok") {
    await answerCallbackQuery(callbackId);
    await showStep(chatId, messageId, {
      text: loaded.kind === "expired"
        ? EXPIRED_MESSAGE
        : "Your channel access isn't active right now. Message @BCSSupport if that doesn't sound right.",
    });
    return;
  }

  const entitled = loaded.entitled;
  const state = readState(link, entitled);
  const current = nextCurrent(state, entitled);
  let note: string | undefined;

  if (action === "skipped") {
    state.skipped = [];
    note = "No problem, let's get the rest.";
  } else if (["joined", "skip", "retry"].includes(action)) {
    const ticker = String(tickerRaw ?? "").toUpperCase();
    // Tamper and staleness in one check: the button only counts for the
    // channel the server says is next, which is derived from the live
    // entitlement. Anything else just re-renders where they really are.
    if (!current || ticker !== current) {
      await answerCallbackQuery(callbackId);
      const fresh = await recheckMembership(telegramUserId, state, entitled);
      await saveState(supabase, link, fresh, entitled);
      await showStep(chatId, messageId,
        await renderStep(supabase, link, telegramUserId, fresh, entitled, { reason: "callback_stale" }));
      return;
    }
    if (action === "skip") {
      state.skipped = [...new Set([...state.skipped, current])];
      note = `Skipped ${current} for now. You can add it any time by messaging me.`;
    } else if (action === "joined") {
      const member = await getChatMember(getChannelChatIds()[current] ?? "", telegramUserId);
      if (!member.inChannel) {
        await answerCallbackQuery(callbackId, `Telegram doesn't show you in ${current} yet.`);
        const step = await renderStep(supabase, link, telegramUserId, state, entitled, {
          note: `Telegram doesn't show you in <b>${current}</b> yet, so I haven't checked it off. Here's a fresh link: tap Join, hit Join Channel, then come back and tap I've joined.`,
          reason: "callback_not_joined_yet",
        });
        await showStep(chatId, messageId, step);
        return;
      }
      state.joined = entitled.filter((t) => t === current || state.joined.includes(t));
      state.skipped = state.skipped.filter((t) => t !== current);
      note = `You're in ${current}.`;
    }
    // retry falls through: renderStep mints a fresh link for the same channel.
  } else {
    await answerCallbackQuery(callbackId);
    return;
  }

  await answerCallbackQuery(callbackId);
  await saveState(supabase, link, state, entitled);
  const step = await renderStep(supabase, link, telegramUserId, state, entitled, {
    note,
    reason: `callback_${action}`,
  });
  await showStep(chatId, messageId, step);
}

async function handleJoinRequest(supabase: Supa, joinRequest: Record<string, any>) {
  const fromId = joinRequest.from?.id;
  const chatId = joinRequest.chat?.id;
  if (!fromId || !chatId) return;

  const { data: link } = await supabase
    .from("bcs_telegram_links")
    .select("*")
    .eq("telegram_user_id", fromId)
    .maybeSingle();

  if (link) {
    const joinUsername = typeof joinRequest.from?.username === "string" && joinRequest.from.username.trim()
      ? joinRequest.from.username.trim()
      : null;
    if (joinUsername !== (link.telegram_username || null)) {
      await supabase
        .from("bcs_telegram_links")
        .update({
          telegram_username: joinUsername,
          updated_at: new Date().toISOString(),
        })
        .eq("id", link.id);
    }
  }

  const entitlement = link ? await loadEntitlement(supabase, link.user_id, link.email) : null;
  // The channel being asked for decides this, not whether the member
  // holds something somewhere. The old check was "any entitlement at
  // all", so one Vigil channel bought approval into every channel whose
  // join link the member could get hold of. An expired trial approves
  // nothing, even before the expiry job has kicked anyone.
  const ticker = tickerForChatId(String(chatId));
  const expired = Boolean(entitlement && isTrialEntitlement(entitlement) && trialExpired(entitlement, new Date()));
  const allowed = Boolean(ticker) && !expired && entitledTickers(entitlement).includes(ticker);
  if (!ticker) {
    console.error(`telegram join request for an unconfigured chat id; declining (user=${fromId})`);
  }

  const result = allowed
    ? await approveJoinRequest(String(chatId), Number(fromId))
    : await declineJoinRequest(String(chatId), Number(fromId));
  // Telegram's answer, not our intention. This used to log "ok" for five
  // approvals the bot had no rights to make.
  if (!result.ok) {
    console.error(
      `telegram join request ${allowed ? "approve" : "decline"} FAILED ticker=${ticker || "unknown"}: ${result.description ?? "unknown"}`,
    );
  }

  await supabase.from("bcs_telegram_actions").insert({
    user_id: link?.user_id ?? null,
    telegram_user_id: fromId,
    ticker: ticker || null,
    action: "approve",
    status: !result.ok ? "error" : allowed ? "ok" : "declined",
    reason: "chat_join_request",
    detail: result.ok ? {} : { description: result.description ?? null, allowed },
  });
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405 });
  }

  // Verify the request really came from Telegram.
  const secret = request.headers.get("x-telegram-bot-api-secret-token") || "";
  if (secret !== requireEnv("TELEGRAM_WEBHOOK_SECRET")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }

  let update: Record<string, any>;
  try {
    update = await request.json();
  } catch {
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }

  const supabase = getSupabaseAdmin();

  try {
    if (update.callback_query) {
      await handleCallback(supabase, update.callback_query);
    } else if (update.message?.text && update.message.from) {
      const text = String(update.message.text).trim();
      const match = text.match(/^\/start\s+(\S+)/);
      if (match) {
        await handleStart(supabase, match[1], update.message.from);
      } else {
        // /start alone, or anything else a linked member types: re-check
        // their real channels and continue the walkthrough.
        await handleMessage(supabase, update.message.from);
      }
    } else if (update.chat_join_request) {
      await handleJoinRequest(supabase, update.chat_join_request);
    }
  } catch (err) {
    console.error("telegram-bot error:", (err as Error).message);
    // Always 200 so Telegram does not retry-storm us on a transient error.
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
});
