/**
 * Trial email: welcome, already used, last day, ended, and the note when
 * a purchase narrows eleven channels into a paid plan. Same delivery path
 * as fulfillment, Postmark when configured and Resend otherwise, because
 * a second mail route is a second thing to debug at 9:31 in the morning.
 *
 * Every message says the end date plainly and says no card is on file.
 * A trial somebody has to guess at reads as a trap, and this one isn't.
 */

import { formatTrialEnd, normalizeEmail } from "./trial.ts";

export const PRICING_URL = "https://pricing.bcs.ad/";

/** Pricing carrying the member's email, so checkout converts this
 *  account instead of minting a second identity. The page strips the
 *  parameter from the URL the moment it reads it. */
export function pricingUrlFor(email: string): string {
  const clean = normalizeEmail(email);
  return clean ? `${PRICING_URL}?email=${encodeURIComponent(clean)}` : PRICING_URL;
}

export function dashboardUrl(): string {
  return String(Deno.env.get("APP_LOGIN_URL") ?? "").trim() ||
    "https://dashboard.bcs.ad/";
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface BcsEmail {
  subject: string;
  text: string;
  html: string;
}

/** One plain shell for all five messages. Lines arrive as paragraphs;
 *  a line starting with "https://" becomes its own link paragraph. */
function compose(subject: string, lines: string[]): BcsEmail {
  const footer = [
    "",
    "Questions? Reply here or email support@bcs.ad.",
    "",
    "Blue Chip Signals | bcs.ad",
    "Trading involves risk. Past performance does not guarantee future results.",
  ];
  const text = [...lines, ...footer].join("\n");
  const body = [...lines, ...footer].filter((l) => l !== "").map((line) => {
    const trimmed = line.trim();
    if (/^https:\/\//.test(trimmed)) {
      return `<p style="margin:0 0 14px"><a href="${esc(trimmed)}" style="color:#c9a96a">${esc(trimmed)}</a></p>`;
    }
    return `<p style="margin:0 0 14px">${esc(line)}</p>`;
  }).join("");
  const html = `<!doctype html><html><body style="margin:0;background:#0b0d10;color:#e8e6e1;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif">` +
    `<div style="max-width:560px;margin:0 auto;padding:36px 24px;font-size:15px;line-height:1.6">${body}</div></body></html>`;
  return { subject, text, html };
}

/** BCS_MAIL_API_BASE exists for the integration tests, which point the
 *  real functions at a local mock inbox. It replaces only the provider's
 *  origin, the path stays the provider's, and it is never set in
 *  production. Same pattern as TELEGRAM_API_BASE in telegram.ts. */
export function mailApiUrl(provider: "postmark" | "resend"): string {
  const base = String(Deno.env.get("BCS_MAIL_API_BASE") ?? "").trim().replace(/\/$/, "");
  if (provider === "postmark") return `${base || "https://api.postmarkapp.com"}/email`;
  return `${base || "https://api.resend.com"}/emails`;
}

export async function sendBcsEmail(toEmail: string, email: BcsEmail): Promise<void> {
  const to = normalizeEmail(toEmail);
  if (!to) return;
  const fromEmail = String(Deno.env.get("FULFILLMENT_FROM_EMAIL") ?? "").trim();
  if (!fromEmail) throw new Error("Missing required environment variable: FULFILLMENT_FROM_EMAIL");
  const postmarkToken = Deno.env.get("POSTMARK_SERVER_TOKEN");
  const resendApiKey = Deno.env.get("RESEND_API_KEY");

  if (postmarkToken) {
    const response = await fetch(mailApiUrl("postmark"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": postmarkToken,
      },
      body: JSON.stringify({
        From: fromEmail,
        To: to,
        Subject: email.subject,
        TextBody: email.text,
        HtmlBody: email.html,
      }),
    });
    if (!response.ok) throw new Error(`Postmark send failed with ${response.status}.`);
    return;
  }
  if (resendApiKey) {
    const response = await fetch(mailApiUrl("resend"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject: email.subject,
        text: email.text,
        html: email.html,
      }),
    });
    if (!response.ok) throw new Error(`Resend send failed with ${response.status}.`);
    return;
  }
  throw new Error("Missing POSTMARK_SERVER_TOKEN or RESEND_API_KEY for trial email delivery.");
}

export function trialWelcomeEmail(params: {
  firstName: string;
  endsAt: Date | string;
  tickers: string[];
  setPasswordLink: string;
  telegramDeepLink: string;
}): BcsEmail {
  const end = formatTrialEnd(params.endsAt);
  const lines = [
    `${params.firstName}, your 7-day trial is running.`,
    "",
    `You have all ${params.tickers.length} live Signal Engines and the full dashboard until ${end}. Then the channels and the dashboard close unless you check out. There's no card on file, so nothing can charge you.`,
    "",
    `Your engines: ${params.tickers.join(", ")}.`,
    "",
    "1. Set your password. It takes about 30 seconds, and we never email passwords themselves.",
    params.setPasswordLink || dashboardUrl(),
    "",
    "2. Open your dashboard.",
    dashboardUrl(),
    "",
    "3. Connect Telegram, where the alerts actually land. This link knows who you are, and it walks you into your channels one at a time, checking each one off as you join.",
    params.telegramDeepLink || dashboardUrl(),
    "",
    "Quiet days stay quiet. The Algo only speaks when a setup earns it, so a silent morning is the system working, not missing.",
  ];
  return compose("Your 7-day trial is running", lines);
}

export function trialAlreadyUsedEmail(params: { firstName: string }): BcsEmail {
  return compose("This email has already had its trial", [
    `${params.firstName}, this address has already used its 7-day trial, so we didn't start a second one.`,
    "",
    "If you're ready to keep the engines, the founding plans are here. Vigil is one engine, Signum is six, and Oculus is every live engine.",
    PRICING_URL,
    "",
    "If you think we've got this wrong, reply to this email and a person will look at it.",
  ]);
}

export function trialExistingAccountEmail(params: { firstName: string }): BcsEmail {
  return compose("You already have a Blue Chip Signals account", [
    `${params.firstName}, this address already has a Blue Chip Signals account, so we didn't start a trial on top of it.`,
    "",
    "Sign in to your dashboard here:",
    dashboardUrl(),
    "",
    "If you were hoping to change plans, the founding plans are here:",
    PRICING_URL,
  ]);
}

export function trialWarningEmail(params: {
  firstName: string;
  endsAt: Date | string;
  checkoutUrl?: string;
}): BcsEmail {
  return compose("Your trial ends tomorrow", [
    `${params.firstName}, your trial ends ${formatTrialEnd(params.endsAt)}.`,
    "",
    "At that point the Telegram channels and the dashboard close on their own. There's no card on file, so you won't be charged for forgetting. You also won't keep the engines by forgetting.",
    "",
    "If the week earned it, pick a founding plan and nothing interrupts you. Vigil keeps one engine, Signum keeps six, and Oculus keeps every live engine you have now.",
    params.checkoutUrl || PRICING_URL,
  ]);
}

export function trialExpiredEmail(params: { firstName: string; checkoutUrl?: string }): BcsEmail {
  return compose("Your trial has ended", [
    `${params.firstName}, your 7 days are up, so we've closed the Telegram channels and the dashboard.`,
    "",
    "Nothing was charged. You never gave us a card.",
    "",
    "The way back is one checkout, and your account and password still work. Vigil is one engine, Signum is six, and Oculus is every live engine you had during the trial.",
    params.checkoutUrl || PRICING_URL,
    "",
    "If the week didn't earn it, that's a fair answer too. Thanks for looking at the real thing instead of a screenshot of it.",
  ]);
}

/** The deliberate narrowing note. Naming every closed channel is the
 *  whole point: a member who finds ten channels gone without a word
 *  assumes something broke, or worse, that something was taken. */
export function trialConvertedEmail(params: {
  firstName: string;
  planName: string;
  keeping: string[];
  closed: string[];
}): BcsEmail {
  const lines = [
    `${params.firstName}, you're in on ${params.planName}. Thank you.`,
    "",
  ];
  if (params.closed.length) {
    lines.push(
      `Your trial carried every live engine, and ${params.planName} carries ${params.keeping.length === 1 ? "one" : params.keeping.length}. So we've closed ${params.closed.join(", ")} on Telegram, on purpose and with this note attached. ${params.keeping.join(", ")} ${params.keeping.length === 1 ? "stays" : "stay"} exactly where you left ${params.keeping.length === 1 ? "it" : "them"}.`,
      "",
      "Nothing else changes. Same account, same password, same dashboard.",
    );
  } else {
    lines.push(
      "Your trial carried every live engine, and so does your plan. Nothing closes, nothing moves, and your Telegram channels stay exactly where they are.",
    );
  }
  lines.push("", "Your dashboard:", dashboardUrl());
  return compose(`You're in on ${params.planName}`, lines);
}

export function trialVigilPendingClosedEmail(params: { firstName: string }): BcsEmail {
  return compose("Pick your engine when you're ready", [
    `${params.firstName}, your Vigil seat is paid for, and it's still waiting on one thing: which engine you want.`,
    "",
    "We've closed the trial's Telegram channels in the meantime, since Vigil carries one engine rather than eleven. Pick yours on the dashboard and our Telegram assistant will walk you straight back into that channel.",
    dashboardUrl(),
  ]);
}
