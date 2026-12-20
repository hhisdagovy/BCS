/**
 * Pure trial logic. A trial is not a plan: the entitlement row says plan
 * "full" at the eleven live engines, exactly like Oculus, and the two
 * trial dates beside it are what make it a trial. A plan value of "trial"
 * would fail the database check and every reader that already understands
 * full, so nothing here invents one.
 *
 * The date is the gate, not the cron job. entitledTickers and the signal
 * RLS function both refuse a trial whose end has passed, so a dead
 * scheduler delays the Telegram kick and the goodbye email. It never
 * keeps the dashboard open.
 */

export const TRIAL_DAYS = 7;
export const TRIAL_WARNING_HOURS = 24;
/** How long a converted Vigil member may sit on the trial's eleven
 *  channels without picking an engine before the sweep closes them. */
export const VIGIL_PICK_GRACE_HOURS = 48;

export interface TrialEntitlement {
  trial_started_at?: unknown;
  trial_ends_at?: unknown;
  [key: string]: unknown;
}

export function normalizeEmail(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

/** Good enough to refuse obvious junk at the door. Deliverability is
 *  proven by the welcome email itself, since the password link and the
 *  bot link only arrive there. */
export function isPlausibleEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email);
}

/** Small on purpose. A maintained blocklist is somebody else's product;
 *  these are the throwaway domains a script reaches for first, and the
 *  Telegram identity rule is what actually stops a second trial. */
const DISPOSABLE_DOMAINS = new Set([
  "10minutemail.com",
  "dispostable.com",
  "fakeinbox.com",
  "getnada.com",
  "guerrillamail.com",
  "inboxkitten.com",
  "maildrop.cc",
  "mailinator.com",
  "mohmal.com",
  "sharklasers.com",
  "temp-mail.org",
  "tempmail.com",
  "throwawaymail.com",
  "trashmail.com",
  "yopmail.com",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = normalizeEmail(email).split("@")[1] ?? "";
  return DISPOSABLE_DOMAINS.has(domain);
}

function parseDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** True while the entitlement carries trial dates. Conversion clears
 *  them, so a paid row never reads as a trial again. Expiry keeps them,
 *  because the dashboard needs to say why the door closed. */
export function isTrialEntitlement(
  entitlement: TrialEntitlement | null | undefined,
): boolean {
  return Boolean(entitlement && parseDate(entitlement.trial_ends_at));
}

export function trialEndsAt(
  entitlement: TrialEntitlement | null | undefined,
): Date | null {
  return entitlement ? parseDate(entitlement.trial_ends_at) : null;
}

/** Fail closed: at the end instant the trial is over, not a second after
 *  somebody's cron notices. */
export function trialExpired(
  entitlement: TrialEntitlement | null | undefined,
  now: Date = new Date(),
): boolean {
  const ends = trialEndsAt(entitlement);
  return ends !== null && now.getTime() >= ends.getTime();
}

/** Whole days a member would say they have left. Six days and an hour
 *  reads as 7, an hour reads as 1, and an ended trial reads as 0. */
export function trialDaysLeft(
  entitlement: TrialEntitlement | null | undefined,
  now: Date = new Date(),
): number {
  const ends = trialEndsAt(entitlement);
  if (!ends) return 0;
  const ms = ends.getTime() - now.getTime();
  if (ms <= 0) return 0;
  return Math.ceil(ms / (24 * 60 * 60 * 1000));
}

export function trialWindow(now: Date = new Date()): { startedAt: Date; endsAt: Date } {
  return {
    startedAt: now,
    endsAt: new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000),
  };
}

function ordinal(day: number): string {
  if (day >= 11 && day <= 13) return `${day}th`;
  if (day % 10 === 1) return `${day}st`;
  if (day % 10 === 2) return `${day}nd`;
  if (day % 10 === 3) return `${day}rd`;
  return `${day}th`;
}

/** "Sunday, December 27th at 2:14 PM Eastern". Market time, because that
 *  is the clock every alert already runs on, and a member should never
 *  have to convert a UTC stamp to know when their access closes. */
export function formatTrialEnd(value: Date | string): string {
  const date = parseDate(value);
  if (!date) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return `${parts.weekday}, ${parts.month} ${ordinal(Number(parts.day))} at ${parts.hour}:${parts.minute} ${parts.dayPeriod} Eastern`;
}

/** Channels that have to come off when a trial narrows into a paid plan,
 *  in the snapshot's order. Oculus keeps everything and returns []. */
export function channelsToClose(granted: string[], keeping: string[]): string[] {
  const keep = new Set(keeping.map((t) => String(t).trim().toUpperCase()));
  return [...new Set(granted.map((t) => String(t).trim().toUpperCase()).filter(Boolean))]
    .filter((t) => !keep.has(t));
}

export type TrialSignupValidation =
  | { ok: true; firstName: string; lastName: string; email: string }
  | { ok: false; status: number; error: string };

/** The whole browser contract for trial-signup. Unknown fields fail
 *  loudly, same as checkout, so a request carrying a plan or a longer
 *  trial looks like what it is. */
export function validateTrialSignupBody(body: unknown): TrialSignupValidation {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, error: "Expected a JSON object." };
  }
  const record = body as Record<string, unknown>;
  const allowed = ["first_name", "last_name", "email", "terms_accepted"];
  const unknown = Object.keys(record).filter((key) => !allowed.includes(key));
  if (unknown.length) {
    return {
      ok: false,
      status: 400,
      error: `Unexpected fields: ${unknown.join(", ")}.`,
    };
  }
  const firstName = String(record.first_name ?? "").trim();
  const lastName = String(record.last_name ?? "").trim();
  const email = normalizeEmail(record.email);
  if (!firstName || !lastName || firstName.length > 80 || lastName.length > 80) {
    return { ok: false, status: 400, error: "Your first and last name are required." };
  }
  if (!isPlausibleEmail(email)) {
    return { ok: false, status: 400, error: "That email address doesn't look right." };
  }
  if (isDisposableEmail(email)) {
    return {
      ok: false,
      status: 400,
      error: "Use an email you'll still have next week. Your password link and Telegram connect link go there.",
    };
  }
  if (record.terms_accepted !== true) {
    return { ok: false, status: 400, error: "Terms must be accepted before the trial can start." };
  }
  return { ok: true, firstName, lastName, email };
}

/** Durable signup limits, checked against bcs_trial_signup_attempts.
 *  Five tries an hour from one address covers a family and a typo;
 *  three a day for one email covers a lost welcome email. */
export const TRIAL_IP_LIMIT = 5;
export const TRIAL_IP_WINDOW_MS = 60 * 60 * 1000;
export const TRIAL_EMAIL_LIMIT = 3;
export const TRIAL_EMAIL_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface TrialLedgerRow {
  status?: unknown;
  user_id?: unknown;
  ends_at?: unknown;
  welcome_sent_at?: unknown;
  [key: string]: unknown;
}

/** A trial whose welcome email never left, and whose week hasn't run out
 *  while it was missing. This is the one case where submitting the form
 *  again has to do real work: the welcome carries the only password link
 *  and the bot link, so answering "already used" would strand a live
 *  trial the member can't reach. A converted or expired row, a row whose
 *  date has passed before the expiry job noticed, and a row that already
 *  got its welcome all stay closed to retries. */
export function trialWelcomePending(
  trial: TrialLedgerRow | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!trial || trial.status !== "active" || !trial.user_id) return false;
  if (trial.welcome_sent_at) return false;
  const ends = parseDate(trial.ends_at);
  return ends !== null && now.getTime() < ends.getTime();
}
