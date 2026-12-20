"""Push alert logic shared by the member routes and the dispatcher.

One rule runs through everything here: nothing cached counts. The
subscription row remembers a phone, the preferences row remembers what
the member toggled, and neither one is authority for what that member
may receive. Every send asks the database again, through
bcs_push_tickers_for_user(), and intersects the answer with the live
eleven, because entitlement alone doesn't keep shadow off a lock screen
(staff get the channel set, NVDA included, and a legacy Vigil NVDA pick
still resolves to NVDA).

The alert source is a trigger-fed outbox, copied from the MCP webhook
pilot (20261208115754) rather than invented as polling. An insert
trigger queues fresh entries, an update trigger queues the transition
into Closed, and trailing-stop housekeeping queues nothing. The
dispatcher is a separate process, so Telegram can't be slowed by any of
this even in principle: the engine's send lives in another repo, and
the most this adds to the signal write is one indexed insert.
"""

import hashlib
import logging
import os
from datetime import datetime, timezone

from services import webpush

log = logging.getLogger(__name__)

# Copy of LIVE_TICKERS in supabase/functions/_shared/tickers.ts. SQL and
# Python can't import TypeScript, so tests/test_push_backend.py parses
# tickers.ts, this list, and the migration rosters and fails on drift.
LIVE_TICKERS = ["SPY", "TSLA", "META", "AAPL", "AMZN", "CRM", "SPCX",
                "MSFT", "GOOGL", "TSM", "AMD"]

ENGINE_NAMES = {
    "SPY": "S&P 500 ETF Trust", "TSLA": "Tesla, Inc.",
    "META": "Meta Platforms", "AAPL": "Apple Inc.",
    "AMZN": "Amazon.com, Inc.", "CRM": "Salesforce, Inc.",
    "SPCX": "SpaceX", "MSFT": "Microsoft Corporation",
    "GOOGL": "Alphabet Inc.", "TSM": "Taiwan Semiconductor",
    "AMD": "Advanced Micro Devices",
}

# A member who never chose gets the quiet lock screen. Full puts a paid
# contract on a screen anyone can pick up, so it should be a choice the
# member makes, not the one we make for them. (Taste call, flagged for
# review: full is also what makes push feel worth installing.)
DEFAULT_DETAIL = "minimal"
DETAIL_LEVELS = ("full", "minimal")

MAX_SUBSCRIPTIONS_PER_USER = 5
TEST_SENDS_PER_HOUR = 5
# An entry older than this isn't news anymore. The trigger applies the
# same window at queue time and the claim function applies it again, so
# a dispatcher that was down for an hour comes back quiet instead of
# buzzing phones about trades that already moved.
MAX_EVENT_AGE_SECONDS = 15 * 60
PUSH_TTL_SECONDS = 15 * 60
MAX_DELIVERY_ATTEMPTS = 3


def dispatcher_enabled():
    return os.environ.get("BCS_PUSH_DISPATCHER_ENABLED", "").strip().lower() in ("1", "true", "yes")


def _rows(res):
    return getattr(res, "data", None) or []


def pushable_tickers(supabase, user_id, email=None):
    """Live engines this user may receive right now, or None if unknown.

    None means the database couldn't be asked, and callers fail closed:
    a send skips the member this run, a route answers 503. An empty list
    is a real answer (revoked, expired trial, legacy shadow pick).
    """
    if supabase is None or not user_id:
        return None
    try:
        res = supabase.rpc("bcs_push_tickers_for_user",
                           {"p_user_id": str(user_id), "p_email": email or None}).execute()
    except Exception as exc:
        log.warning("[BCS] Push entitlement RPC unavailable: %s", exc)
        return None
    data = getattr(res, "data", None)
    if data is None:
        return None
    granted = {str(t).strip().upper() for t in data if str(t).strip()}
    # The intersection is the shadow guard, and it runs here even though
    # the SQL function also applies it. Belt and suspenders is cheap when
    # the failure mode is a shadow signal on someone's lock screen.
    return [t for t in LIVE_TICKERS if t in granted]


def filter_engines(requested, pushable):
    """Requested toggles, narrowed to what entitlement actually grants."""
    if not isinstance(requested, (list, tuple)):
        return None
    want = {str(t).strip().upper() for t in requested if str(t).strip()}
    return [t for t in pushable if t in want]


def clean_detail(value, fallback=DEFAULT_DETAIL):
    v = str(value or "").strip().lower()
    return v if v in DETAIL_LEVELS else fallback


# ---------- stored state ----------

def get_preferences(supabase, user_id):
    rows = _rows(supabase.table("bcs_push_preferences").select("*")
                 .eq("user_id", str(user_id)).limit(1).execute())
    return rows[0] if rows else None


def save_preferences(supabase, user_id, engines, detail_level):
    row = {
        "user_id": str(user_id),
        "engines": list(engines),
        "detail_level": detail_level,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    supabase.table("bcs_push_preferences").upsert(row, on_conflict="user_id").execute()
    return row


def subscriptions_for(supabase, user_id):
    return _rows(supabase.table("bcs_push_subscriptions").select("*")
                 .eq("user_id", str(user_id)).execute())


def enabled_engines(prefs, pushable):
    """What actually buzzes: saved toggles intersected with today's plan.

    No preferences row means the member hasn't narrowed anything yet, so
    everything they're entitled to is on. A row with an empty list means
    they turned it all off, which is a different answer and stays one.
    """
    if prefs is None:
        return list(pushable)
    saved = {str(t).strip().upper() for t in (prefs.get("engines") or [])}
    return [t for t in pushable if t in saved]


def endpoint_hash(endpoint):
    return hashlib.sha256(str(endpoint).encode()).hexdigest()


def _sub_for_send(row):
    return {"endpoint": row["endpoint"],
            "keys": {"p256dh": row["p256dh"], "auth": row["auth"]}}


def send_to_subscription(supabase, row, note, sender=None, ttl=PUSH_TTL_SECONDS):
    """One send, with pruning. Returns 'sent', 'pruned', or 'failed'."""
    status, error = (sender or webpush.send_one)(_sub_for_send(row), note, ttl=ttl)
    if status in (404, 410):
        # The phone unsubscribed or the install is gone. Forget it on the
        # spot, the way Lumen does, instead of failing at it forever.
        try:
            supabase.table("bcs_push_subscriptions").delete() \
                .eq("endpoint", row["endpoint"]).execute()
        except Exception as exc:
            log.warning("[BCS] Push subscription prune failed: %s", exc)
        return "pruned", status
    if 200 <= status < 300:
        return "sent", status
    log.warning("[BCS] Push send failed (%s): %s", status, error)
    return "failed", status


# ---------- payloads ----------

def _num(value):
    try:
        if value is None or value == "":
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


def _strike(value):
    n = _num(value)
    if n is None:
        return None
    return ("%.2f" % n).rstrip("0").rstrip(".")


def _money(value):
    n = _num(value)
    return None if n is None else "$%.2f" % n


def alert_url(signal_id, symbol=None):
    """Tap target: the dashboard, behind auth, opening this alert.

    The dashboard has no alert deep link today, so ?alert=<id> is new
    contract the frontend implements. Relative on purpose: the service
    worker resolves it against whichever origin the member installed,
    and the alert itself never rides in the URL, only its id.
    """
    base = os.environ.get("BCS_PUSH_DASHBOARD_URL", "").strip() or "/dashboard.html"
    url = "%s?alert=%s" % (base, signal_id)
    # The symbol lets the dashboard filter the tape to this engine when
    # the alert sits outside the six newest, even if the alerts event
    # fired before the push module started listening.
    if symbol:
        url += "&symbol=%s" % symbol
    return url


def alert_note(signal, kind, detail_level):
    """The notification a member sees, built only from fields the row carries.

    Full mode degrades by dropping missing fields, never by printing a
    blank or inventing a level. No dollar P&L in either mode: modeled
    trades keep realized_pnl null on purpose, and a lock screen is the
    wrong place to compute a figure the row doesn't carry. No timing
    claims either; that wording is Canon's.
    """
    symbol = str(signal.get("stock") or "").strip().upper()
    closed = kind == "close"
    note = {
        "kind": kind,
        "symbol": symbol,
        "signal_id": str(signal.get("id") or ""),
        "url": alert_url(signal.get("id") or "", symbol),
        "tag": "bcs-%s-%s" % (kind, signal.get("id") or symbol),
    }
    if detail_level != "full":
        note["title"] = "%s alert closed" % symbol if closed else "New %s alert" % symbol
        note["body"] = "Open the dashboard to see it."
        return note

    contract = str(signal.get("contract_type") or "").strip()
    contract = {"call": "Call", "put": "Put"}.get(contract.lower(), contract)
    strike = _strike(signal.get("strike"))
    head = [symbol]
    if contract:
        head.append(contract)
    if strike:
        head.append("$" + strike)
    note["title"] = " ".join(head) + (" closed" if closed else "")

    parts = []
    if closed:
        reason = str(signal.get("exit_reason") or "").strip()
        if reason:
            parts.append(reason)
        exit_premium = _money(signal.get("exit_premium"))
        if exit_premium:
            parts.append("Exit premium %s" % exit_premium)
        exit_price = _money(signal.get("exit_price"))
        if exit_price:
            parts.append("%s %s" % (symbol, exit_price))
    else:
        expiration = str(signal.get("expiration") or "").strip()
        if expiration:
            parts.append("Expires %s" % expiration)
        premium = _money(signal.get("premium"))
        if premium:
            parts.append("Premium %s" % premium)
        price = _money(signal.get("price"))
        if price:
            parts.append("%s %s" % (symbol, price))
        stop = _money(signal.get("play_stop"))
        if stop:
            parts.append("Stop %s" % stop)
    note["body"] = " · ".join(parts) or "Open the dashboard to see it."
    return note


TEST_NOTE = {
    "kind": "test",
    "symbol": None,
    "signal_id": None,
    "title": "Push alerts work on this device",
    "body": "That's the whole chain: your account, the push service, and this phone.",
    "url": "/dashboard.html",
    "tag": "bcs-push-test",
}


# ---------- dispatcher ----------

def claim_events(supabase, limit=8):
    """Claim ready outbox events with skip-locked, so two dispatchers
    can't send the same event twice."""
    res = supabase.rpc("bcs_claim_push_events", {"p_limit": limit}).execute()
    return _rows(res)


def _finish_event(supabase, event_id):
    supabase.table("bcs_push_outbox").update(
        {"finished_at": datetime.now(timezone.utc).isoformat()}
    ).eq("event_id", event_id).execute()


def dispatch_event(supabase, event, sender=None):
    """Send one outbox event to every phone that's entitled right now.

    Returns counts. The event finishes when nobody is left to retry:
    everyone eligible either got it, was pruned, or used up their
    attempts. A transient failure leaves the event open, and the claim
    function brings it back after a minute if it's still fresh.
    """
    counts = {"sent": 0, "pruned": 0, "failed": 0, "skipped": 0}
    signal_rows = _rows(supabase.table("bcs_signals").select("*")
                        .eq("id", event["signal_id"]).limit(1).execute())
    if not signal_rows:
        _finish_event(supabase, event["event_id"])
        return counts
    signal = signal_rows[0]
    symbol = str(signal.get("stock") or "").strip().upper()
    if symbol not in LIVE_TICKERS:
        # A stray or shadow row in bcs_signals ends here, unsent.
        log.warning("[BCS] Push event for non-live %s dropped", symbol or "?")
        _finish_event(supabase, event["event_id"])
        return counts

    deliveries = {d["endpoint_hash"]: d for d in _rows(
        supabase.table("bcs_push_deliveries").select("*")
        .eq("event_id", event["event_id"]).execute())}
    subs = _rows(supabase.table("bcs_push_subscriptions").select("*").execute())

    # Entitlement is per member, not per phone, but it's still asked
    # fresh for every member on every event. Nothing from subscribe
    # time survives into this decision.
    by_user = {}
    for row in subs:
        by_user.setdefault(str(row["user_id"]), []).append(row)

    retry_left = False
    for user_id, user_subs in by_user.items():
        email = next((r.get("email") for r in user_subs if r.get("email")), None)
        pushable = pushable_tickers(supabase, user_id, email)
        if pushable is None:
            retry_left = True  # couldn't ask; try again while it's fresh
            continue
        if symbol not in pushable:
            counts["skipped"] += len(user_subs)
            continue
        prefs = get_preferences(supabase, user_id)
        if symbol not in enabled_engines(prefs, pushable):
            counts["skipped"] += len(user_subs)
            continue
        detail = clean_detail((prefs or {}).get("detail_level"))
        note = alert_note(signal, event.get("event_kind") or "entry", detail)
        for row in user_subs:
            h = endpoint_hash(row["endpoint"])
            prior = deliveries.get(h)
            if prior and prior.get("status") in ("sent", "pruned"):
                continue
            attempts = int((prior or {}).get("attempts") or 0)
            if attempts >= MAX_DELIVERY_ATTEMPTS:
                continue
            # The delivery row lands before the HTTP call counts as
            # attempted, so a crash mid-send can't quietly resend to
            # everyone. Web push can still duplicate rarely on its own.
            ledger = {
                "event_id": event["event_id"], "endpoint_hash": h,
                "user_id": user_id, "status": "sending",
                "attempts": attempts + 1,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            supabase.table("bcs_push_deliveries").upsert(
                ledger, on_conflict="event_id,endpoint_hash").execute()
            outcome, status = send_to_subscription(supabase, row, note, sender=sender)
            counts[outcome] += 1
            ledger.update({"status": outcome, "http_status": status,
                           "updated_at": datetime.now(timezone.utc).isoformat()})
            supabase.table("bcs_push_deliveries").upsert(
                ledger, on_conflict="event_id,endpoint_hash").execute()
            if outcome == "failed" and attempts + 1 < MAX_DELIVERY_ATTEMPTS:
                retry_left = True

    if not retry_left:
        _finish_event(supabase, event["event_id"])
    return counts


def run_once(supabase, sender=None, limit=8):
    """One dispatch pass. Never raises: a bad event must not kill the loop."""
    totals = {"events": 0, "sent": 0, "pruned": 0, "failed": 0, "skipped": 0}
    for event in claim_events(supabase, limit=limit):
        totals["events"] += 1
        try:
            counts = dispatch_event(supabase, event, sender=sender)
        except Exception as exc:
            log.exception("[BCS] Push event %s failed: %s", event.get("event_id"), exc)
            continue
        for k, v in counts.items():
            totals[k] += v
    return totals
