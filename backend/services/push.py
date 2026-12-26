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
trigger queues fresh entries, update triggers queue TP1, TP2, and the
transition into Closed, and trailing-stop housekeeping queues nothing. The
dispatcher is a separate process, so Telegram can't be slowed by any of
this even in principle: the engine's send lives in another repo, and
the most this adds to the signal write is one indexed insert.
"""

import hashlib
import logging
import os
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo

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

# Full is the default. The owner designed and approved the full set on
# his own phone on December 20th, 2026, and it is what makes push feel
# worth installing. Minimal stays one tap away for a member who does
# not want a contract on a lock screen anyone can pick up.
DEFAULT_DETAIL = "full"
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


def save_preferences(supabase, user_id, engines, detail_level, pushable=None):
    engines = list(engines)
    if pushable is not None:
        # A save only speaks for engines the plan covers today. Toggles
        # for live engines outside today's plan survive a downgrade, so
        # an upgrade restores the member's choices instead of silence.
        current = get_preferences(supabase, user_id) or {}
        keep = {str(t).strip().upper() for t in (current.get("engines") or [])}
        keep -= set(pushable)
        engines = [t for t in LIVE_TICKERS if t in set(engines) or t in keep]
    row = {
        "user_id": str(user_id),
        "engines": engines,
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


def _dec(value):
    n = _num(value)
    return None if n is None else Decimal(str(n))


def _fmt2(value):
    """Two decimals, half up, so 13.075 reads 13.08 the way a person
    rounding a premium expects, not 13.07 the way binary floats do."""
    d = _dec(value)
    return None if d is None else str(d.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _money(value):
    v = _fmt2(value)
    return None if v is None else "$" + v


def _price(value):
    return _fmt2(value)


def _dollar_diff(entry_premium, later_premium):
    """Per-contract dollar difference, or None when a leg is missing.

    Options trade in hundreds, so the premium move times 100 is the
    figure the dashboard shows as P&L. Whole dollars drop the cents
    (+$720); anything with cents keeps both (+$132.50)."""
    a, b = _dec(entry_premium), _dec(later_premium)
    if a is None or b is None:
        return None
    diff = ((b - a) * 100).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    sign = "+" if diff >= 0 else "−"
    amount = abs(diff)
    text = str(int(amount)) if amount == int(amount) else str(amount)
    return "%s$%s" % (sign, text)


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


def _date_et(raw):
    raw = str(raw or "").strip()
    if not raw:
        return None
    if len(raw) == 10:
        try:
            return date.fromisoformat(raw)
        except ValueError:
            return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(ZoneInfo("America/New_York")).date()


def _signal_date_et(signal):
    return _date_et(signal.get("timestamp") or signal.get("created_at"))


def _closed_weekday_et(signal):
    """Weekday the trade closed, Eastern, or None when the row does
    not say. A weekday title is only honest when this matches it."""
    closed = _date_et(signal.get("closed_at"))
    return closed.strftime("%A") if closed else None


def _expiration_text(signal):
    raw = str(signal.get("expiration") or "").strip()[:10]
    if not raw:
        return None
    try:
        exp = date.fromisoformat(raw)
    except ValueError:
        return "Expires %s" % raw
    if _signal_date_et(signal) == exp:
        return "Expires today"
    return "Expires %s" % exp.strftime("%a, %b %-d")


def _contract(signal):
    contract = str(signal.get("contract_type") or "").strip()
    return {"call": "Call", "put": "Put"}.get(contract.lower(), contract)


def _entry_premium(signal):
    return signal.get("entry_premium_real") if _num(signal.get("entry_premium_real")) is not None else signal.get("premium")


def _premium_line(signal, later_premium):
    """Line 1 for targets and closes: both premiums and the dollars
    when the row carries them, a clean fallback when it does not. Old
    force-close records have no exit premium, and this never invents
    one or a dollar figure to go with it."""
    entry = _entry_premium(signal)
    entry_m, later_m = _money(entry), _money(later_premium)
    if entry_m and later_m:
        return "%s → %s · %s" % (entry_m, later_m, _dollar_diff(entry, later_premium))
    strike, contract = _strike(signal.get("strike")), _contract(signal)
    head = " ".join(x for x in (strike, contract) if x)
    if entry_m:
        return " · ".join(x for x in (head, "%s entry" % entry_m) if x)
    if later_m:
        return " · ".join(x for x in (head, "%s exit" % later_m) if x)
    return head or None


def _close_copy(signal, symbol):
    """Short title tag and the reason line for a close.

    TP3 is the only close that celebrates. Everything else gets the
    stop sign and a tag short enough to fit a banner, with the fuller
    reason on line 2 where it has room."""
    reason = str(signal.get("exit_reason") or "").strip()
    key = reason.lower().replace("-", " ").replace("_", " ")
    price = _price(signal.get("exit_price"))
    after = " after TP2" if signal.get("tp2_at") else " after TP1" if signal.get("tp1_at") else ""
    def at(text, suffix=""):
        return "Closed · %s at %s%s" % (text, price, suffix) if price else "Closed · %s%s" % (text, suffix)
    if "tp3" in key or "final target" in key:
        return "💰 %s • TP3 💰" % symbol, at("Final target") if price else "Closed · Final target hit"
    if "trailing" in key:
        # No "after TP1" here. The approved banner kept this line short,
        # and the TP banners already told that part of the story.
        return "🛑 %s • Trailing 🛑" % symbol, at("Trailing stop")
    # A weekday tag names today or it names nothing. The Thursday and
    # Friday force closes keep their approved titles when the close
    # really landed on that weekday, Eastern. A mismatch, or a row
    # with no closed_at to check, falls back to End of day instead
    # of guessing. An end-of-day close is its own reason every day:
    # SPY closes that way Monday through Friday, so grouping it with
    # the Friday force close put "Friday" on a Monday banner.
    weekday = _closed_weekday_et(signal)
    if "thursday" in key:
        if weekday == "Thursday":
            line = "Closed at %s%s" % (price, after) if price else "Closed Thursday%s" % after
            return "🛑 %s • Thursday 🛑" % symbol, line
        line = "Closed at %s%s" % (price, after) if price else "Closed%s" % after
        return "🛑 %s • End of day 🛑" % symbol, line
    if "friday" in key and weekday == "Friday":
        return "🛑 %s • Friday 🛑" % symbol, at("End of day")
    if "friday" in key or "end of day" in key or "eod" in key:
        return "🛑 %s • End of day 🛑" % symbol, at("End of day")
    if "continuation" in key or "next" in key:
        return "🛑 %s • Next day 🛑" % symbol, at("Continuation failed")
    if "stop" in key:
        return "🛑 %s • Stop 🛑" % symbol, at("Initial stop") if price else "Closed · Initial stop hit"
    if reason:
        return "🛑 %s • Closed 🛑" % symbol, at(reason)
    return ("🛑 %s • Closed 🛑" % symbol,
            "Closed at %s" % price if price else "Closed")


def alert_note(signal, kind, detail_level):
    """The notification a member sees, built only from fields the row carries.

    The owner approved this set on his real iPhone on December 20th,
    2026: emoji on both sides of a short title, the premium move and
    its per-contract dollars on line 1, the reason on line 2. Full
    mode degrades by dropping missing fields, never by printing a
    blank or inventing a level or a premium. No timing claims either;
    that wording is Canon's.
    """
    symbol = str(signal.get("stock") or "").strip().upper()
    kind = kind if kind in ("entry", "tp1", "tp2", "close") else "entry"
    note = {
        "kind": kind,
        "symbol": symbol,
        "signal_id": str(signal.get("id") or ""),
        "url": alert_url(signal.get("id") or "", symbol),
        "tag": "bcs-%s-%s" % (kind, signal.get("id") or symbol),
    }
    if detail_level != "full":
        note["title"] = {"entry": "New %s alert" % symbol,
                         "close": "%s alert closed" % symbol}.get(
                             kind, "%s alert update" % symbol)
        note["body"] = "Open the dashboard to see it."
        return note

    if kind == "entry":
        contract, strike = _contract(signal), _strike(signal.get("strike"))
        head = " ".join(x for x in (strike, contract) if x)
        note["title"] = ("🚨 %s • %s 🚨" % (head, symbol) if head
                         else "🚨 %s 🚨" % symbol)
        first = []
        if _money(_entry_premium(signal)):
            first.append("Premium %s" % _money(_entry_premium(signal)))
        if _price(signal.get("price")):
            first.append("Entry %s" % _price(signal.get("price")))
        second = []
        if _expiration_text(signal):
            second.append(_expiration_text(signal))
        if _price(signal.get("play_stop")):
            second.append("Stop %s" % _price(signal.get("play_stop")))
        lines = [" · ".join(x) for x in (first, second) if x]
        note["body"] = "\n".join(lines) or "Open the dashboard to see it."
        return note

    if kind in ("tp1", "tp2"):
        n = kind[-1]
        note["title"] = "💸 %s • TP%s 💸" % (symbol, n)
        price = _price(signal.get("tp%s_price" % n))
        which = "First" if n == "1" else "Second"
        line2 = ("%s target at %s · Still open" % (which, price) if price
                 else "%s target hit · Still open" % which)
        line1 = _premium_line(signal, signal.get("tp%s_premium" % n))
        note["body"] = "\n".join(x for x in (line1, line2) if x)
        return note

    note["title"], line2 = _close_copy(signal, symbol)
    exit_premium = (signal.get("exit_premium_real")
                    if _num(signal.get("exit_premium_real")) is not None
                    else signal.get("exit_premium"))
    line1 = _premium_line(signal, exit_premium)
    note["body"] = "\n".join(x for x in (line1, line2) if x)
    return note

TEST_NOTE = {
    "kind": "test",
    "symbol": None,
    "signal_id": None,
    "title": "Test alert",
    "body": "Push works on this phone.",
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


def newest_first(user_subs):
    """One member's subscriptions, newest first.

    Push stays subscribable on both the dashboard and the app, but one
    event buzzes one subscription per member: a phone with both
    installed must not get two banners for one alert. The server can't
    tell two installs are the same phone, so the newest subscription
    wins and the rest are suppressed for that event. updated_at moves
    on every re-subscribe, so the surface the member touched last is
    the one that buzzes. Endpoint breaks ties so the choice is stable.
    """
    return sorted(
        user_subs,
        key=lambda r: (str(r.get("updated_at") or r.get("created_at") or ""),
                       str(r.get("endpoint") or "")),
        reverse=True)


def dispatch_event(supabase, event, sender=None):
    """Send one outbox event to every member entitled right now, one
    subscription per member, newest first.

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

    kind = event.get("event_kind") or "entry"
    # A retried entry must never land after the close banner. Once the
    # row is closed, the close carries the whole story.
    if kind == "entry" and str(signal.get("status") or "").strip().lower() == "closed":
        _finish_event(supabase, event["event_id"])
        return counts
    # A target banner says "Still open", so it must never land after
    # the trade stopped being open. One update can set tp2_at and close
    # the row together; the close banner carries the whole story, and
    # the queued target finishes unsent. Same for a TP1 that only
    # reaches the dispatcher after TP2 already happened.
    if kind in ("tp1", "tp2") and (
            str(signal.get("status") or "").strip().lower() == "closed"
            or (kind == "tp1" and signal.get("tp2_at"))):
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
        note = alert_note(signal, kind, detail)
        ranked = newest_first(user_subs)
        for i, row in enumerate(ranked):
            h = endpoint_hash(row["endpoint"])
            prior = deliveries.get(h)
            if prior and prior.get("status") == "sent":
                # Already delivered to this member. The rest stay
                # suppressed, same as a fresh send below.
                counts["skipped"] += len(ranked) - i - 1
                break
            if prior and prior.get("status") == "pruned":
                continue  # dead install; the next surface may still buzz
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
            if outcome == "pruned" or (
                    outcome == "failed"
                    and attempts + 1 >= MAX_DELIVERY_ATTEMPTS):
                continue  # one delivered banner is the goal, try the next
            # Sent, or failed and holding for retry: either way this
            # member's other subscriptions are suppressed for the event.
            counts["skipped"] += len(ranked) - i - 1
            if outcome == "failed" and attempts + 1 < MAX_DELIVERY_ATTEMPTS:
                retry_left = True
            break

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
