# harness-visible:2026-11-30T13:45:00Z
"""Real P&L backend half (engine PR #131).

The engine sends entry provenance on insert (premium_source /
premium_origin, stored as entry_premium_source / entry_premium_origin)
and six close fields on close (exit_premium_origin, entry_premium_real,
exit_premium_real, realized_pnl, premium_source, premium_modeled),
stored verbatim. The backend is a dumb passthrough: the engine
computes the math. Absent keys stay null, so a modeled trade can
never leak a real-looking dollar figure.
"""

import pytest

API_KEY = {"X-Api-Key": "test-key-signal-context"}

INSERT = {
    "stock": "TSLA",
    "price": 410.0,
    "vwap": 409.0,
    "mfi": 55.0,
    "contract": {
        "type": "Call",
        "strike": 410.0,
        "premium": 9.15,
        "expiration": "2026-12-04",
        "volume": 100,
    },
}

CLOSE = {
    "kind": "close",
    "stock": "TSLA",
    "strike": 410.0,
    "contract_type": "Call",
    "reason": "Initial Stop Hit",
    "exit_price": 405.0,
}


def _insert(client, extra=None):
    body = {**INSERT, **(extra or {})}
    res = client.post("/api/signals/new", headers=API_KEY, json=body)
    assert res.status_code == 200, res.get_json()
    return res.get_json()["signal_id"]


def _row(fake_supabase, signal_id):
    rows = (
        fake_supabase.table("bcs_signals")
        .select("*")
        .eq("external_id", signal_id)
        .execute()
        .data
    )
    assert len(rows) == 1
    return rows[0]


def test_insert_stores_entry_provenance(client, fake_supabase):
    signal_id = _insert(client, {"premium_source": "midpoint", "premium_origin": "moomoo_live"})
    row = _row(fake_supabase, signal_id)
    assert row["entry_premium_source"] == "midpoint"
    assert row["entry_premium_origin"] == "moomoo_live"


def test_insert_leaves_provenance_null_when_absent(client, fake_supabase):
    signal_id = _insert(client)
    row = _row(fake_supabase, signal_id)
    assert row["entry_premium_source"] is None
    assert row["entry_premium_origin"] is None


def test_close_stores_all_six_real_pnl_fields(client, fake_supabase):
    signal_id = _insert(client, {"premium_source": "midpoint", "premium_origin": "moomoo_live"})
    res = client.post(
        "/api/signals/tp-update",
        headers=API_KEY,
        json={
            **CLOSE,
            "exit_premium": 11.45,
            "exit_premium_source": "midpoint",
            "exit_premium_origin": "moomoo_live",
            "entry_premium_real": 9.15,
            "exit_premium_real": 11.45,
            "realized_pnl": 230.0,
            "premium_source": "moomoo_live",
            "premium_modeled": False,
        },
    )
    assert res.status_code == 200, res.get_json()
    row = _row(fake_supabase, signal_id)
    assert row["status"] == "Closed"
    assert row["exit_premium_origin"] == "moomoo_live"
    assert row["entry_premium_real"] == 9.15
    assert row["exit_premium_real"] == 11.45
    assert row["realized_pnl"] == 230.0
    assert row["premium_source"] == "moomoo_live"
    assert row["premium_modeled"] is False


def test_close_leaves_real_pnl_null_on_modeled_trade(client, fake_supabase):
    signal_id = _insert(client)
    res = client.post(
        "/api/signals/tp-update",
        headers=API_KEY,
        json={
            **CLOSE,
            "exit_premium": 8.55,
            "exit_premium_source": "midpoint",
            "premium_source": "modeled",
            "premium_modeled": True,
        },
    )
    assert res.status_code == 200, res.get_json()
    row = _row(fake_supabase, signal_id)
    assert row["status"] == "Closed"
    assert row.get("exit_premium_origin") is None
    assert row.get("entry_premium_real") is None
    assert row.get("exit_premium_real") is None
    assert row.get("realized_pnl") is None
    assert row["premium_source"] == "modeled"
    assert row["premium_modeled"] is True


def test_close_without_any_pnl_fields_still_closes(client, fake_supabase):
    signal_id = _insert(client)
    res = client.post("/api/signals/tp-update", headers=API_KEY, json=CLOSE)
    assert res.status_code == 200, res.get_json()
    row = _row(fake_supabase, signal_id)
    assert row["status"] == "Closed"
    assert row.get("realized_pnl") is None


def test_tp_branch_ignores_pnl_fields(client, fake_supabase):
    signal_id = _insert(client)
    res = client.post(
        "/api/signals/tp-update",
        headers=API_KEY,
        json={
            "kind": "tp",
            "stock": "TSLA",
            "strike": 410.0,
            "contract_type": "Call",
            "tp_level": 1,
            "current_price": 415.0,
            "realized_pnl": 999.0,
        },
    )
    assert res.status_code == 200, res.get_json()
    row = _row(fake_supabase, signal_id)
    assert row["status"] == "TP1"
    assert row.get("realized_pnl") is None


def test_stop_stores_active_stop_price(client, fake_supabase):
    # Live trailing stop (engine PR #163): position_watch posts the
    # engine's current stop on each scan. The backend is a dumb
    # passthrough, it writes the number on the latest open row and
    # leaves the status alone.
    signal_id = _insert(client)
    res = client.post(
        "/api/signals/tp-update",
        headers=API_KEY,
        json={
            "kind": "stop",
            "stock": "TSLA",
            "strike": 410.0,
            "contract_type": "Call",
            "active_stop_price": 408.50,
        },
    )
    assert res.status_code == 200, res.get_json()
    assert res.get_json()["updated"] == "stop"
    row = _row(fake_supabase, signal_id)
    assert row["active_stop_price"] == 408.50
    assert row["status"] == "Open"


def test_stop_requires_active_stop_price(client, fake_supabase):
    _insert(client)
    res = client.post(
        "/api/signals/tp-update",
        headers=API_KEY,
        json={
            "kind": "stop",
            "stock": "TSLA",
            "strike": 410.0,
            "contract_type": "Call",
        },
    )
    assert res.status_code == 400, res.get_json()


def test_stop_on_closed_position_returns_404(client, fake_supabase):
    _insert(client)
    res = client.post("/api/signals/tp-update", headers=API_KEY, json=CLOSE)
    assert res.status_code == 200, res.get_json()
    res = client.post(
        "/api/signals/tp-update",
        headers=API_KEY,
        json={
            "kind": "stop",
            "stock": "TSLA",
            "strike": 410.0,
            "contract_type": "Call",
            "active_stop_price": 408.50,
        },
    )
    assert res.status_code == 404, res.get_json()


# The /api/signals/latest serializer tests retired with the route on
# December 19th, 2026. The dashboard reads bcs_signals directly and
# normalizeSupabaseRow carries these fields; the frontend suites cover it.


def test_tp3_close_records_tp3_premium(client, fake_supabase):
    """TP3 Final Target close: the exit premium IS the TP3 premium.

    The direct-API close branch used to store exit_premium only, so
    tp3_premium stayed NULL on every row (80 TP3 closes, 0 populated).
    The Telegram-parser path had the copy; this branch did not.
    """
    signal_id = _insert(client, {"premium_source": "midpoint", "premium_origin": "moomoo_live"})
    res = client.post(
        "/api/signals/tp-update",
        headers=API_KEY,
        json={
            **CLOSE,
            "reason": "TP3 Final Target",
            "exit_premium": 11.45,
            "exit_premium_source": "midpoint",
            "exit_premium_origin": "moomoo_live",
            "entry_premium_real": 9.15,
            "exit_premium_real": 11.45,
            "realized_pnl": 230.0,
            "premium_source": "moomoo_live",
            "premium_modeled": False,
        },
    )
    assert res.status_code == 200, res.get_json()
    row = _row(fake_supabase, signal_id)
    assert row["status"] == "Closed"
    assert row["exit_premium"] == 11.45
    assert row["tp3_premium"] == 11.45
    assert row["tp3_premium_source"] == "midpoint"


def test_non_tp3_close_leaves_tp3_premium_null(client, fake_supabase):
    signal_id = _insert(client)
    res = client.post(
        "/api/signals/tp-update",
        headers=API_KEY,
        json={
            **CLOSE,
            "reason": "Initial Stop Hit",
            "exit_premium": 8.55,
            "exit_premium_source": "midpoint",
        },
    )
    assert res.status_code == 200, res.get_json()
    row = _row(fake_supabase, signal_id)
    assert row["status"] == "Closed"
    assert row["exit_premium"] == 8.55
    assert row.get("tp3_premium") is None
    assert row.get("tp3_premium_source") is None
