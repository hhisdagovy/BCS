"""Public scan counter route: a labelled lifetime estimate.

Serves "~82,000 scans since 2025 and counting" for the homepage iceberg
section. The total has two parts with different kinds of certainty, and
the response keeps them separate so the page can say so plainly:

- Recorded, scan by scan. Since 2026-09-11 the engines write one
  DEBUG_RUN line per run to daily debug files. A line with reason=ok means
  the run had clean, fresh bars and went on to evaluate; warmup, stale and
  insufficient-data runs don't count. This part ticks up by genuine scans
  during a session.
- Estimated before that. Nobody counted scans before 2026-09-11, so the
  base is a reconstruction from the engine schedules preserved in git,
  real NYSE sessions, and each era's own warmup rules. Central estimate
  34,613, encoded as 34,600, with an honest range of 29,072 to 35,896.
  The full audit, era by era with commit evidence, stays in the private
  workspace, since it names engine schedules and internals that don't
  belong in a public repo. The base was not fitted
  to a copy number: an earlier attempts-based base (39,100) was withdrawn
  because it mixed attempts before September with evaluations after it.

March and April 2025 have no dated artifact, so public copy says "since
2025", never "since March". The page must keep the tilde and the method
line; that's the basis on which Hamza approved this counter.

Aggregates only leave this file. The debug fields are tame, but a
per-symbol breakdown would still leak which name held a position over a
holiday, so there is no breakdown at any point.
"""

import os
import re
import threading
import time
from datetime import datetime, time as dt_time
from zoneinfo import ZoneInfo

from flask import jsonify

from app_state import state

app = state.app

SCAN_DEBUG_DIR = os.environ.get(
    "SCAN_DEBUG_DIR", "/opt/signal-engine/screeners/logs"
)

# Pre-record reconstruction, central case rounded to the nearest 100.
# Range 29,072 to 35,896; almost the whole width is whether the 2025
# schedules actually ran before November, which only the unpulled Telegram
# history can settle. Full audit: private workspace,
# bcs-iceberg/audits/scan-counter-reconstruction-2026-12-17.md.
ESTIMATED_BASE = 34600
RECORDED_SINCE = "2026-09-11"

# Verified read-only on the VPS 2026-12-17: 68 sessions with scans,
# 47,962 reason=ok scans through 2026-12-17 (Thanksgiving zero,
# 2026-09-25 missing everywhere and not filled in). Counting only newer
# files means a disk cleanup or a rebuilt box can't silently shrink the
# published total. Files after this date always count live.
_RECORDED_BASE_THROUGH = "2026-12-17"
_RECORDED_BASE_SCANS = 47962
_RECORDED_BASE_LAST_SESSION = "2026-12-17"

_ET = ZoneInfo("America/New_York")
_FILE_RE = re.compile(r"^screener_debug_(\d{4}-\d{2}-\d{2})\.log$")
# reason=ok is the completed-scan marker. Don't require the trailing
# fields: the format already changed once, mid-day on 2026-09-24, and a
# strict full-line regex would silently drop thousands of scans.
_SCAN_RE = re.compile(
    r"^DEBUG_RUN symbol=\S+ strategy_interval=\S+ latest_bar_ts=\S+ "
    r"reason=ok(?: |$)"
)
_CACHE_TTL_SECONDS = 20
# A session counts as live while today's file is still being written.
# Scans land at least every few minutes all session, so half an hour of
# silence means it's over. That covers the close, half days, and a stalled
# engine without a hardcoded holiday calendar.
_LIVE_QUIET_SECONDS = 30 * 60
_SESSION_END_ET = dt_time(16, 5)

_cache_lock = threading.Lock()
_cache = {"at": 0.0, "payload": None}


def _now_et():
    return datetime.now(_ET)


def _count_day(path):
    """Completed scans in one daily debug file.

    Only newline-terminated lines count, so a line caught mid-append never
    inflates the number. Repeated symbol/bar pairs are distinct cron runs
    where the feed hadn't advanced; each one evaluated again, so no dedupe.
    """
    try:
        with open(path, "rb") as f:
            data = f.read()
    except OSError:
        return 0
    if not data.endswith(b"\n"):
        data = data[: data.rfind(b"\n") + 1]
    return sum(
        1
        for line in data.decode("utf-8", "replace").splitlines()
        if _SCAN_RE.match(line)
    )


def scan_payload(now=None, directory=None):
    """Build the public payload, or None when the debug directory is gone.

    A missing directory is a 503 rather than the base alone, because the
    base by itself would sit there looking current while newer scans went
    uncounted. The module shows nothing on a failed fetch, by design.
    """
    now = now or _now_et()
    directory = directory or SCAN_DEBUG_DIR
    try:
        names = os.listdir(directory)
    except OSError:
        return None

    today = now.date().isoformat()
    recorded = _RECORDED_BASE_SCANS
    session_date = _RECORDED_BASE_LAST_SESSION
    live = False

    newer = []
    for name in names:
        match = _FILE_RE.match(name)
        if match and _RECORDED_BASE_THROUGH < match.group(1) <= today:
            newer.append((match.group(1), name))

    for date, name in sorted(newer):
        path = os.path.join(directory, name)
        count = _count_day(path)
        if count == 0:
            continue  # holiday file, or the first minutes after the open
        recorded += count
        session_date = date
        if date == today:
            try:
                mtime = os.path.getmtime(path)
            except OSError:
                mtime = None
            # The file's mtime is the actual last write. The bar timestamp
            # inside the line isn't a wall clock (10-minute bars label the
            # end), so it can't drive this.
            live = (
                now.time() < _SESSION_END_ET
                and mtime is not None
                and -300 < now.timestamp() - mtime < _LIVE_QUIET_SECONDS
            )

    return {
        "total": ESTIMATED_BASE + recorded,
        "recorded": recorded,
        "estimated_base": ESTIMATED_BASE,
        "recorded_since": RECORDED_SINCE,
        "session_date": session_date,
        "live": live,
    }


@app.route("/api/scans/total")
def scans_total():
    """Return the labelled lifetime estimate and its recorded part."""
    with _cache_lock:
        if _cache["payload"] is None or time.time() - _cache["at"] >= _CACHE_TTL_SECONDS:
            _cache["payload"] = scan_payload()
            _cache["at"] = time.time()
        payload = _cache["payload"]
    if payload is None:
        return jsonify({"error": "Scan data is not available yet."}), 503
    return jsonify(payload)
