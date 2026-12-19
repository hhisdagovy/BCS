"""Latest closed shadow trade per shadow symbol, for the channel pages.

The engine publisher writes one small JSON file (one closed trade per
shadow symbol, win or lose, plaque fields only). This route serves it
through a whitelist rather than trusting the file: fixed shadow set,
exact field list, and a trade only passes when it says shadow and
closed, so a live record or an extra field can't reach the page even
if the file somehow carried one. Premium provenance rides along so
the page labels an estimate as an estimate. A missing file says 503
instead of inventing trades.
"""

import json
import os
import threading
import time

from flask import jsonify

from app_state import state

app = state.app

TRADES_FILE = os.environ.get(
    "SHADOW_LATEST_TRADES_FILE",
    "/opt/mission-control/data/shadow_latest_trades.json",
)
_CACHE_TTL_SECONDS = 20
_SYMBOLS = ("NVDA", "BABA", "QQQ", "NFLX", "AVGO", "PLTR", "COIN", "JPM", "ORCL")
_FIELDS = (
    "symbol", "shadow", "status", "setup_title", "contract_type",
    "strike", "expiry", "entry_at_et", "exit_at_et",
    "underlying_at_entry", "underlying_at_exit",
    "premium_at_entry", "premium_at_exit", "premium_provenance",
    "targets_at_entry", "initial_stop", "active_stop_at_exit",
    "exit_reason", "computed_pnl_per_contract",
)
_cache_lock = threading.Lock()
_cache = {"at": 0.0, "payload": None}


def shadow_latest_payload(trades_file=None):
    try:
        with open(trades_file or TRADES_FILE) as f:
            raw = json.load(f)
    except (OSError, ValueError):
        return None
    if not isinstance(raw, dict) or not isinstance(raw.get("trades"), dict):
        return None
    trades = {}
    for symbol in _SYMBOLS:
        trade = raw["trades"].get(symbol)
        if (
            isinstance(trade, dict)
            and trade.get("shadow") is True
            and trade.get("status") == "closed"
            and trade.get("symbol") == symbol
        ):
            trades[symbol] = {k: trade.get(k) for k in _FIELDS}
        else:
            trades[symbol] = None
    return {
        "schema_version": raw.get("schema_version"),
        "generated_at_et": raw.get("generated_at_et"),
        "trades": trades,
    }


@app.route("/api/shadow/latest-trades")
def shadow_latest_trades():
    """Return the latest closed shadow trade per shadow symbol."""
    with _cache_lock:
        if _cache["payload"] is None or time.time() - _cache["at"] >= _CACHE_TTL_SECONDS:
            _cache["payload"] = shadow_latest_payload()
            _cache["at"] = time.time()
        payload = _cache["payload"]
    if payload is None:
        return jsonify({"error": "Shadow trades are not available yet."}), 503
    return jsonify(payload)
