"""Public iceberg stats: the aggregate counts under one alert.

One fetch for the homepage section. The engine side already does the
counting: its publisher writes a small JSON file every minute in
session and freezes the completed session in the evening. This route
only assembles that file with the lifetime scan total from
routes/scans.py, because the publisher deliberately leaves the
labelled estimate and the market state to the backend.

Aggregates only, enforced here rather than trusted. The whitelist
below picks named count, date, and flag fields and drops everything
else, so a symbol, direction, strike, premium, dollar figure, or
per-symbol breakdown can't reach the page even if the publisher file
somehow carried one. A test asserts the exact field list, so nobody
widens the feed casually later. Intraday candidate, alert, gate, and
open-variant counts are approved exactly because they carry none of
that: a visitor who sees something fired still doesn't know what the
trade is.

Refuse rather than fake, the same temperament as the scans route. A
missing publisher file still returns the scan total and market state,
because those are real, and the page hides what it doesn't have. A
stale session never poses as today: once the scans say a new session
is live and the publisher hasn't caught up, the old session and its
scans-today drop out until the publisher writes the new one. When
nothing at all is readable, the route says 503 instead of inventing
a payload.
"""

import json
import os
import re
import threading
import time
from datetime import datetime, time as dt_time
from zoneinfo import ZoneInfo

from flask import jsonify

from app_state import state
from routes.scans import scan_payload

app = state.app

STATS_FILE = os.environ.get(
    "ICEBERG_STATS_FILE", "/opt/mission-control/data/iceberg_stats.json"
)

_ET = ZoneInfo("America/New_York")
_CACHE_TTL_SECONDS = 20
_SESSION_END_ET = dt_time(16, 5)
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_INSTANT_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$"
)

# The exact field list, group by group, with the shape each field must
# prove. Anything not named here doesn't exist as far as this route is
# concerned, and a named field with the wrong shape drops quietly.
_FIELDS = {
    "session": {
        "date": "date", "state": ("live", "final"), "scans": "count",
        "entries_allowed": "count", "entry_location_vetoes": "count",
        "weekly_gate_suppressions": "count", "candidates": "count",
        "alerts": "count",
    },
    "prints": {
        "engine_names_total": "count", "names": "count",
        "session_date": "date", "as_of_et": "instant",
        "final": "flag", "estimate": "flag",
    },
    "sweep": {
        "symbols": "count", "history_days_per_symbol": "count",
        "date": "date",
    },
    "book": {
        "variant_open": "count", "variant_closed": "count",
        "variant_fires": "count", "managed_trades": "count",
        "managed_trades_as_of": "date", "as_of": "date",
    },
    "fleet": {
        "shadow_engines": "count", "observers": "count", "as_of": "date",
    },
    "build": {
        "tests": "count", "tests_as_of": "date", "trading_days": "count",
        "months": "count", "sunday_reviews": "count",
        "sunday_reviews_as_of": "date",
    },
}
_PUBLISHED_SCANS = {
    "today": "count", "refused_total": "count", "refused_since": "date",
}

_cache_lock = threading.Lock()
_cache = {"at": 0.0, "payload": None}
_UNREAD = object()


def _clean(value, shape):
    if shape == "count":
        # Booleans are ints in Python, and a flag where a count belongs
        # is a broken file, not a 1.
        if isinstance(value, bool) or not isinstance(value, int):
            return None
        return value if 0 <= value <= 999_999_999_999 else None
    if shape == "flag":
        return value if isinstance(value, bool) else None
    if shape == "date":
        return value if isinstance(value, str) and _DATE_RE.match(value) else None
    if shape == "instant":
        return value if isinstance(value, str) and _INSTANT_RE.match(value) else None
    return value if value in shape else None  # an enum tuple


def _group(raw, fields):
    if not isinstance(raw, dict):
        return None
    clean = {}
    for name, shape in fields.items():
        value = _clean(raw.get(name), shape)
        if value is not None:
            clean[name] = value
    return clean or None


def iceberg_payload(now=None, stats_file=None, scans=_UNREAD):
    """Build the public payload, or None when nothing real is readable."""
    now = now or datetime.now(_ET)
    if scans is _UNREAD:
        scans = scan_payload(now=now)
    try:
        with open(stats_file or STATS_FILE) as f:
            published = json.load(f)
        if not isinstance(published, dict):
            published = {}
    except (OSError, ValueError):
        published = {}

    groups = {}
    for name, fields in _FIELDS.items():
        group = _group(published.get(name), fields)
        if group:
            groups[name] = group
    published_scans = _group(published.get("scans"), _PUBLISHED_SCANS) or {}
    session = groups.get("session") or {}

    # The scans route already knows whether a session is actually
    # being written, without a holiday calendar. The section shares
    # that one market state.
    scan_session = (scans or {}).get("session_date")
    scans_live = bool((scans or {}).get("live"))
    today = now.date().isoformat()
    session_live = (
        session.get("state") == "live"
        and session.get("date") == today
        and now.time() < _SESSION_END_ET
    )

    # A new session is running but the publisher hasn't written it
    # yet. Yesterday's funnel under a live dot would be a lie by
    # framing, so the stale session waits outside.
    if scans_live and session.get("date") and session["date"] != scan_session:
        groups.pop("session", None)
        session = {}
        published_scans.pop("today", None)
        session_live = False

    if scans_live or session_live:
        market_state = "open"
    elif now.weekday() >= 5:
        market_state = "weekend"
    else:
        market_state = "closed"

    if scans is None and not groups:
        return None

    payload = {
        "market": {
            "state": market_state,
            "as_of_et": _clean(published.get("generated_at_et"), "instant"),
            "session_date": session.get("date") or scan_session,
        }
    }
    payload["market"] = {
        k: v for k, v in payload["market"].items() if v is not None
    }
    if scans is not None:
        payload["scans"] = {
            **scans,
            **published_scans,
            "live": market_state == "open",
        }
    elif published_scans:
        payload["scans"] = {**published_scans, "live": market_state == "open"}
    payload.update(groups)
    return payload


@app.route("/api/iceberg/stats")
def iceberg_stats():
    """Return the aggregate counts behind the homepage iceberg."""
    with _cache_lock:
        if _cache["payload"] is None or time.time() - _cache["at"] >= _CACHE_TTL_SECONDS:
            _cache["payload"] = iceberg_payload()
            _cache["at"] = time.time()
        payload = _cache["payload"]
    if payload is None:
        return jsonify({"error": "Iceberg stats are not available yet."}), 503
    return jsonify(payload)
