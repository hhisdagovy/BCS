"""Public scan counter route.

Serves how many scans the engines have actually run in the current (or
most recent) session, for the homepage iceberg section. The engines write
one timestamped decision row per scan, one file per symbol per day, and
this route counts those rows. Read-only, no secrets, no writes.

The rows themselves carry gate verdicts, regime state, and which names are
live versus shadow. None of that is public, so the response is the count,
the session date, and whether the session is live. Nothing else leaves
this file, and there is no per-symbol breakdown at any point.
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

app = state.app

SCAN_DECISIONS_DIR = os.environ.get(
    "SCAN_DECISIONS_DIR", "/root/app/logs/shadow_decisions"
)

_ET = ZoneInfo("America/New_York")
_FILE_RE = re.compile(r"^.+_(\d{4}-\d{2}-\d{2})\.jsonl$")
_CACHE_TTL_SECONDS = 20
# A session counts as live while today's scans are still landing. Scans
# arrive at least every few minutes all session, so half an hour of
# silence means the session is over. That covers the close, half days,
# and a stalled engine without a hardcoded holiday calendar.
_LIVE_QUIET_SECONDS = 30 * 60
_SESSION_END_ET = dt_time(16, 5)

_cache_lock = threading.Lock()
_cache = {"at": 0.0, "payload": None}


def _now_et():
    return datetime.now(_ET)


def _count_session(directory, filenames):
    """Count decision rows across one session's files.

    Returns (count, latest_scan) where latest_scan is an aware datetime or
    None. A line counts only when it parses as a row with a timestamp, so
    a partial line caught mid-write never inflates the number.
    """
    count = 0
    latest = None
    for name in filenames:
        try:
            with open(os.path.join(directory, name)) as f:
                lines = f.readlines()
        except OSError:
            continue
        for line in lines:
            line = line.strip()
            if not line:
                continue
            try:
                row = json.loads(line)
                ts = datetime.fromisoformat(row["ts_utc"])
            except (ValueError, KeyError, TypeError):
                continue
            count += 1
            if latest is None or ts > latest:
                latest = ts
    return count, latest


def scan_payload(now=None, directory=None):
    """Build the public payload, or None when no session exists at all.

    The session comes from the rows themselves. If today has scans, the
    market traded. If it doesn't, whether that's a weekend, a holiday, or
    pre-market, the most recent day with scans is the last session.
    """
    now = now or _now_et()
    directory = directory or SCAN_DECISIONS_DIR
    try:
        names = os.listdir(directory)
    except OSError:
        return None

    by_date = {}
    for name in names:
        match = _FILE_RE.match(name)
        if match and match.group(1) <= now.date().isoformat():
            by_date.setdefault(match.group(1), []).append(name)

    for session_date in sorted(by_date, reverse=True):
        count, latest = _count_session(directory, by_date[session_date])
        if count == 0:
            continue
        live = (
            session_date == now.date().isoformat()
            and now.time() < _SESSION_END_ET
            and latest is not None
            and -300 < (now - latest).total_seconds() < _LIVE_QUIET_SECONDS
        )
        return {"scans": count, "session_date": session_date, "live": live}
    return None


@app.route("/api/scans/today")
def scans_today():
    """Return the real scan count for the current or most recent session."""
    with _cache_lock:
        if _cache["payload"] is None or time.time() - _cache["at"] >= _CACHE_TTL_SECONDS:
            _cache["payload"] = scan_payload()
            _cache["at"] = time.time()
        payload = _cache["payload"]
    if payload is None:
        return jsonify({"error": "Scan data is not available yet."}), 503
    return jsonify(payload)
