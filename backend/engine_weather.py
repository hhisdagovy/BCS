"""Read-only, recorded-R summaries of live engine CSV trade logs.

This module deliberately has no dependency on Flask, Supabase, or engine code.
It never calculates R from prices and never modifies a source log.
"""

import csv
import math
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo


LIVE_TICKERS = ("SPY", "TSLA", "META", "AAPL", "AMZN", "CRM", "SPCX", "MSFT", "GOOGL", "TSM", "AMD")

# First live day per engine that flipped from shadow. The trade logs carry
# no mode marker (the thesis live_entry field is never populated, and the
# log has no shadow column), and the engine is live now, so without this
# the pre-flip shadow paper trades would count as live. A trade counts
# only when it was ENTERED on or after the engine's live date: an entry
# before the flip is a shadow trade even if it closed after the flip.
# Engines absent from this map were live before the window. Update this
# map when an engine flips live, in the same change as the roster edit.
LIVE_SINCE = {
    "CRM": date(2026, 11, 26),
    "SPCX": date(2026, 11, 26),
    "MSFT": date(2026, 11, 26),
    "GOOGL": date(2026, 11, 26),
    "TSM": date(2026, 11, 30),
    "AMD": date(2026, 12, 2),
}
ET = ZoneInfo("America/New_York")
REFRESH_SECONDS = 30
WINDOW_SESSIONS = 20
METHODOLOGY = (
    "Ranked by total recorded closed R over the latest 20 NYSE trading sessions, "
    "using the exit date in Eastern Time. R is the engine's direction-adjusted "
    "underlying stock move divided by its original stop risk; it is not an options "
    "fill or return. Open trades are excluded. Only trades entered on or after the "
    "engine's live date count; earlier paper trades are excluded. Missing recorded "
    "R leaves an engine unranked. Hot, cold and flat describe this window, not a "
    "forecast or sizing advice."
)


def _observed(day):
    if day.weekday() == 5:
        return day - timedelta(days=1)
    if day.weekday() == 6:
        return day + timedelta(days=1)
    return day


def _weekday(year, month, weekday, occurrence):
    first = date(year, month, 1)
    return first + timedelta(days=(weekday - first.weekday()) % 7 + 7 * (occurrence - 1))


def _easter(year):
    # Gregorian computus; Good Friday is a full NYSE closure.
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month, day = divmod(h + l - 7 * m + 114, 31)
    return date(year, month, day + 1)


def nyse_holidays(year):
    """Scheduled full closures and known extraordinary closures.

    Half days remain trading sessions. Future unscheduled exchange closures must
    be added when announced. New Year's Saturday has no Friday observance at NYSE.
    """
    new_year = date(year, 1, 1)
    holidays = {
        new_year + timedelta(days=1) if new_year.weekday() == 6 else new_year,
        _weekday(year, 2, 0, 3),
        _easter(year) - timedelta(days=2),
        max(date(year, 5, day) for day in range(25, 32) if date(year, 5, day).weekday() == 0),
        _observed(date(year, 7, 4)),
        _weekday(year, 9, 0, 1),
        _weekday(year, 11, 3, 4),
        _observed(date(year, 12, 25)),
    }
    if year >= 1998:
        holidays.add(_weekday(year, 1, 0, 3))
    if year >= 2022:
        holidays.add(_observed(date(year, 6, 19)))
    exceptional = {
        date(2001, 9, 11), date(2001, 9, 12), date(2001, 9, 13), date(2001, 9, 14),
        date(2004, 6, 11), date(2007, 1, 2), date(2012, 10, 29), date(2012, 10, 30),
        date(2018, 12, 5), date(2025, 1, 9),
    }
    holidays.update(day for day in exceptional if day.year == year)
    return holidays


def is_trading_session(day):
    return day.weekday() < 5 and day not in nyse_holidays(day.year)


def trading_sessions(end_day, count=WINDOW_SESSIONS):
    """Return ascending trading dates, including today if it is a session date."""
    days = []
    cursor = end_day
    while len(days) < count:
        if is_trading_session(cursor):
            days.append(cursor)
        cursor -= timedelta(days=1)
    return list(reversed(days))


def configured_engines(value=None):
    """Only a validated live roster can determine file names."""
    raw = os.environ.get("BCS_WEATHER_ENGINES") if value is None else value
    if raw is None:
        return list(LIVE_TICKERS)
    roster = [item.strip().upper() for item in raw.split(",") if item.strip()]
    if not roster or any(item not in LIVE_TICKERS for item in roster):
        raise ValueError("BCS_WEATHER_ENGINES must be a non-empty subset of the live engine roster")
    return list(dict.fromkeys(roster))


def _timestamp(raw):
    if not raw or not raw.strip():
        return None
    try:
        parsed = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        # The canonical field explicitly names UTC; naive values mean UTC.
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except (ValueError, TypeError):
        return None


def _recorded_r(raw):
    try:
        value = float(raw)
        return value if math.isfinite(value) else None
    except (ValueError, TypeError):
        return None


def _excluded(row, ticker):
    if str(row.get("ticker") or "").strip().upper() != ticker:
        return True
    for field in ("is_test", "test", "is_shadow", "shadow"):
        if str(row.get(field, "")).strip().lower() in ("true", "1", "yes"):
            return True
    if str(row.get("mode", "")).strip().lower() in ("test", "shadow", "paper", "backtest"):
        return True
    engine_name = str(row.get("bot_name") or "").upper()
    if "TEST" in engine_name or "SHADOW" in engine_name:
        return True
    direction = str(row.get("direction", "")).strip().upper()
    return direction not in ("CALL", "PUT", "LONG", "SHORT")


def _empty_engine(ticker, state, reason=None):
    return {
        "ticker": ticker, "rank": None, "status": state,
        "total_r": None, "mean_r": None, "closed_count": 0, "last_closed_at": None,
        "wins": 0, "losses": 0, "flats": 0, "missing_r": 0,
        "streak": {"kind": "none", "count": 0}, "sparkline": [],
        "coverage": {"state": state, "recorded_r_count": 0, "closed_count": 0,
                     "missing_r_count": 0, "invalid_record_count": 0,
                     "source": "recorded_engine_csv", "reason": reason},
    }


def _summarize_engine(ticker, log_dir, sessions, now):
    engine = _empty_engine(ticker, "unavailable", "Trade log is unavailable.")
    path = log_dir / ticker.lower() / (ticker.lower() + "_trade_log.csv")
    try:
        with path.open(newline="", encoding="utf-8-sig") as handle:
            reader = csv.DictReader(handle, strict=True)
            required = {"trade_id", "ticker", "direction", "exit_time_utc", "exit_r_multiple"}
            if not reader.fieldnames or not required.issubset(reader.fieldnames):
                engine["coverage"]["reason"] = "Trade log is missing required recorded-result fields."
                return engine
            rows = list(reader)
    except (OSError, UnicodeError, csv.Error):
        return engine

    # CSV engines may append corrections. Last canonical record wins, including
    # corrections to open or future exits; duplicate fills never inflate totals.
    unique = {}
    unidentified = []
    for row in rows:
        if _excluded(row, ticker):
            continue
        trade_id = str(row.get("trade_id") or "").strip()
        if trade_id:
            unique[trade_id] = row
        else:
            unidentified.append(row)

    session_set = set(sessions)
    closed = []
    invalid = 0
    for row in list(unique.values()) + unidentified:
        exit_raw = row.get("exit_time_utc", "")
        if not exit_raw or not exit_raw.strip():
            continue  # Open trades have no realized result.
        exit_time = _timestamp(exit_raw)
        if exit_time is None:
            invalid += 1  # Cannot establish whether it belongs to this window.
            continue
        if exit_time > now or exit_time.astimezone(ET).date() not in session_set:
            continue
        live_since = LIVE_SINCE.get(ticker)
        if live_since is not None:
            entry_time = _timestamp(row.get("entry_time_utc", ""))
            if entry_time is not None and entry_time.astimezone(ET).date() < live_since:
                continue  # Entered while the engine was still shadow paper.
        if not str(row.get("trade_id") or "").strip():
            invalid += 1
            continue
        closed.append((exit_time, str(row["trade_id"]), _recorded_r(row.get("exit_r_multiple"))))
    closed.sort(key=lambda item: (item[0], item[1]))
    recorded = [item for item in closed if item[2] is not None]
    missing = len(closed) - len(recorded)
    complete = not missing and not invalid
    state = "complete" if complete and closed else "no-data" if complete else "incomplete"
    engine = _empty_engine(ticker, state)
    engine["closed_count"] = len(closed)
    if closed:
        engine["last_closed_at"] = closed[-1][0].isoformat().replace("+00:00", "Z")
    engine["missing_r"] = missing
    engine["coverage"].update(
        state=state, recorded_r_count=len(recorded), closed_count=len(closed),
        missing_r_count=missing, invalid_record_count=invalid,
        reason="Some closed records have missing R or invalid identifiers/timestamps." if not complete else None,
    )
    engine["wins"] = sum(item[2] > 0 for item in recorded)
    engine["losses"] = sum(item[2] < 0 for item in recorded)
    engine["flats"] = sum(item[2] == 0 for item in recorded)
    if not complete or not closed:
        return engine  # A partial total cannot compete with complete engine data.
    total = math.fsum(item[2] for item in recorded)
    engine["total_r"] = round(total, 6)
    engine["mean_r"] = round(total / len(recorded), 6)
    engine["status"] = "hot" if engine["total_r"] > 0 else "cold" if engine["total_r"] < 0 else "flat"
    last_sign = 1 if recorded[-1][2] > 0 else -1 if recorded[-1][2] < 0 else 0
    streak_count = 0
    for item in reversed(recorded):
        sign = 1 if item[2] > 0 else -1 if item[2] < 0 else 0
        if sign != last_sign:
            break
        streak_count += 1
    engine["streak"] = {"kind": {1: "win", -1: "loss", 0: "flat"}[last_sign], "count": streak_count}
    daily = {day: [] for day in sessions}
    for exit_time, _, value in recorded:
        daily[exit_time.astimezone(ET).date()].append(value)
    cumulative = []
    for day in sessions:
        cumulative.extend(daily[day])
        engine["sparkline"].append({"date": day.isoformat(), "cumulative_r": round(math.fsum(cumulative), 6)})
    return engine


def build_engine_weather(now=None, log_dir=None, engines=None):
    """Read a fresh aggregate snapshot. Caller supplies HTTP no-store headers."""
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    now = now.astimezone(timezone.utc)
    roster = configured_engines() if engines is None else configured_engines(",".join(engines))
    source = Path(log_dir if log_dir is not None else os.environ.get("BCS_ENGINE_LOG_DIR", "/opt/signal-engine/screeners"))
    sessions = trading_sessions(now.astimezone(ET).date())
    summaries = [_summarize_engine(ticker, source, sessions, now) for ticker in roster]
    ranked = sorted((item for item in summaries if item["total_r"] is not None), key=lambda item: (-item["total_r"], item["ticker"]))
    unranked = [item for item in summaries if item["total_r"] is None]
    previous_total = None
    previous_rank = None
    for position, item in enumerate(ranked, 1):
        rank = previous_rank if item["total_r"] == previous_total else position
        item["rank"] = rank
        previous_total, previous_rank = item["total_r"], rank
    ordered = ranked + unranked
    return {
        "as_of": now.isoformat().replace("+00:00", "Z"),
        "window_start": sessions[0].isoformat(), "window_end": sessions[-1].isoformat(),
        "window_sessions": WINDOW_SESSIONS, "timezone": "America/New_York",
        "live_engines": roster, "order": [item["ticker"] for item in ordered],
        "engines": ordered, "refresh_seconds": REFRESH_SECONDS,
        "methodology": METHODOLOGY,
    }


def build_weather_report(now=None, log_dir=None, engines=None):
    """Public backend endpoint adapter; same fresh-read summary contract."""
    return build_engine_weather(now=now, log_dir=log_dir, engines=engines)
