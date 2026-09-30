"""Trade replay intraday bars route.

Serves 1-minute bars for a symbol + date so the signal history page can
replay a past trading day with the play's levels overlaid.

Data source: Yahoo Finance 1m (free, no API key, ~60 days of history).
Direct browser fetches to Yahoo fail (no CORS headers), so the backend
proxies server-side. Bars are cached on disk per symbol+day: historical
days never change, so each symbol-day costs exactly one Yahoo call ever;
today's bars refresh at most once per minute.

Deploy note: this route lives in the Flask backend, which ships
independently from the static Pages frontend.
"""

import json
import os
import re
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import jsonify, request

from app_state import state

app = state.app

CACHE_DIR = os.environ.get("REPLAY_BARS_CACHE", "/opt/bcs/data/replay_bars")
TODAY_TTL_SECONDS = 60
YAHOO_TIMEOUT = 15
MAX_LOOKBACK_DAYS = 75  # Yahoo 1m covers ~60 days; fail fast beyond that

SYMBOL_RE = re.compile(r"^[A-Z0-9]{1,6}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ET = ZoneInfo("America/New_York")

# Simple guard for the upstream Yahoo fetch: at most FETCH_BURST live
# fetches per minute across all callers. Cached days never touch Yahoo,
# so real replay use stays far under this; it only blunts enumeration.
FETCH_BURST = 20
_fetch_times = []


def _cache_path(symbol, date_str):
    safe = f"{symbol}_{date_str}.json"
    return os.path.join(CACHE_DIR, safe)


def _read_cache(symbol, date_str):
    path = _cache_path(symbol, date_str)
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _write_cache(symbol, date_str, payload):
    try:
        os.makedirs(CACHE_DIR, exist_ok=True)
        tmp = _cache_path(symbol, date_str) + ".tmp"
        with open(tmp, "w") as f:
            json.dump(payload, f)
        os.replace(tmp, _cache_path(symbol, date_str))
    except OSError:
        # Cache is a performance optimization; a failed write must not
        # break the response.
        pass


def _fetch_yahoo_1m(symbol, date_str):
    """Fetch 1m bars for one ET calendar date. Returns list of
    [ts_ms, open, high, low, close, volume] sorted by time."""
    day = datetime.strptime(date_str, "%Y-%m-%d").replace(tzinfo=ET)
    period1 = int(day.timestamp())
    period2 = int((day + timedelta(days=1)).timestamp())
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
        f"?interval=1m&period1={period1}&period2={period2}"
    )
    req = urllib.request.Request(
        url, headers={"User-Agent": "Mozilla/5.0 (BCS replay bars)"}
    )
    with urllib.request.urlopen(req, timeout=YAHOO_TIMEOUT) as resp:
        data = json.load(resp)
    try:
        result = data["chart"]["result"][0]
    except (KeyError, IndexError, TypeError):
        return []
    stamps = result.get("timestamp") or []
    quotes = (result.get("indicators") or {}).get("quote") or [{}]
    q = quotes[0]
    opens = q.get("open") or []
    highs = q.get("high") or []
    lows = q.get("low") or []
    closes = q.get("close") or []
    vols = q.get("volume") or []
    bars = []
    for i, ts in enumerate(stamps):
        # Keep only bars inside the requested ET date (Yahoo can return
        # pre/post-market spillover outside the window).
        bar_day = datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(ET)
        if bar_day.strftime("%Y-%m-%d") != date_str:
            continue
        o, h, l, c = opens[i], highs[i], lows[i], closes[i]
        if o is None or h is None or l is None or c is None:
            continue
        v = vols[i] if i < len(vols) and vols[i] is not None else 0
        bars.append(
            [
                int(ts * 1000),
                round(float(o), 4),
                round(float(h), 4),
                round(float(l), 4),
                round(float(c), 4),
                int(v),
            ]
        )
    bars.sort(key=lambda b: b[0])
    return bars


@app.route("/api/replay/bars")
def replay_bars():
    """GET /api/replay/bars?symbol=TSLA&date=2026-09-28 -> 1m bars."""
    symbol = (request.args.get("symbol") or "").upper().strip()
    date_str = (request.args.get("date") or "").strip()
    if not SYMBOL_RE.match(symbol):
        return jsonify({"error": "Bad symbol."}), 400
    if not DATE_RE.match(date_str):
        return jsonify({"error": "Bad date. Use YYYY-MM-DD."}), 400
    try:
        day = datetime.strptime(date_str, "%Y-%m-%d").replace(tzinfo=ET).date()
    except ValueError:
        return jsonify({"error": "Bad date. Use YYYY-MM-DD."}), 400
    today_et = datetime.now(ET).date()
    if day > today_et:
        return jsonify({"error": "Date is in the future."}), 400
    if (today_et - day).days > MAX_LOOKBACK_DAYS:
        return jsonify(
            {"error": "1-minute history only covers the last 60 days."}
        ), 404

    cached = _read_cache(symbol, date_str)
    is_today = day == today_et
    if cached is not None:
        if not is_today:
            cached["cached"] = True
            return jsonify(cached)
        fetched_at = cached.get("fetched_at") or 0
        if time.time() - fetched_at < TODAY_TTL_SECONDS:
            cached["cached"] = True
            return jsonify(cached)

    now = time.time()
    _fetch_times[:] = [t for t in _fetch_times if now - t < 60]
    if len(_fetch_times) >= FETCH_BURST:
        return jsonify({"error": "Busy. Try again in a minute."}), 429
    _fetch_times.append(now)

    try:
        bars = _fetch_yahoo_1m(symbol, date_str)
    except Exception:
        app.logger.exception("[replay] Yahoo fetch failed for %s %s", symbol, date_str)
        return jsonify({"error": "Price data is temporarily unavailable."}), 502

    payload = {
        "symbol": symbol,
        "date": date_str,
        "source": "yahoo-1m",
        "bars": bars,
        "fetched_at": int(time.time()),
        "cached": False,
    }
    _write_cache(symbol, date_str, payload)
    return jsonify(payload)
