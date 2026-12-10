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


def test_latest_serializer_carries_pnl_fields():
    from routes.signals import _signals_json_from_supabase_rows

    rows = _signals_json_from_supabase_rows([{
        "id": "sig-1",
        "stock": "TSLA",
        "price": 410.0,
        "status": "Closed",
        "closed_at": "2026-11-30T15:00:00",
        "entry_premium_source": "midpoint",
        "entry_premium_origin": "moomoo_live",
        "exit_premium_origin": "moomoo_live",
        "entry_premium_real": 9.15,
        "exit_premium_real": 11.25,
        "realized_pnl": 210.0,
        "premium_source": "moomoo_live",
        "premium_modeled": False,
    }])
    assert len(rows) == 1
    out = rows[0]
    assert out["entry_premium_source"] == "midpoint"
    assert out["entry_premium_origin"] == "moomoo_live"
    assert out["exit_premium_origin"] == "moomoo_live"
    assert out["entry_premium_real"] == 9.15
    assert out["exit_premium_real"] == 11.25
    assert out["realized_pnl"] == 210.0
    assert out["premium_source"] == "moomoo_live"
    assert out["premium_modeled"] is False


def test_latest_serializer_leaves_pnl_fields_null_when_absent():
    from routes.signals import _signals_json_from_supabase_rows

    rows = _signals_json_from_supabase_rows([{
        "id": "sig-2",
        "stock": "SPY",
        "price": 600.0,
        "status": "Closed",
        "closed_at": "2026-11-20T15:00:00",
    }])
    assert len(rows) == 1
    out = rows[0]
    assert out["realized_pnl"] is None
    assert out["entry_premium_real"] is None
    assert out["exit_premium_real"] is None
    assert out["premium_modeled"] is None


def test_latest_serializer_carries_play_fields():
    # AAPL Nov 25 regression row (PR #156 backfill): the planned levels
    # must survive the serializer or the dashboard dots stay starved.
    from routes.signals import _signals_json_from_supabase_rows

    rows = _signals_json_from_supabase_rows([{
        "id": "aapl-1125",
        "stock": "AAPL",
        "price": 355.505,
        "status": "Closed",
        "tp1_at": "2026-11-27T14:30:00",
        "tp1_price": 359.0,
        "tp2_at": "2026-11-27T14:30:00",
        "tp2_price": 359.0,
        "exit_reason": "Thursday Force Close",
        "exit_price": 356.2,
        "closed_at": "2026-11-27T14:40:00",
        "play_entry": 355.505,
        "play_tp1": 357.505,
        "play_tp2": 359.105,
        "play_tp3": 361.505,
        "play_stop": 353.905,
        "play_logged_at": "2026-12-03T10:00:00",
    }])
    assert len(rows) == 1
    out = rows[0]
    assert out["play_entry"] == 355.505
    assert out["play_tp1"] == 357.505
    assert out["play_tp2"] == 359.105
    assert out["play_tp3"] == 361.505
    assert out["play_stop"] == 353.905
    assert out["play_logged_at"] == "2026-12-03T10:00:00"
    # The stamped touch prices still ride along for the tap detail line.
    assert out["tp1_price"] == 359.0
    assert out["tp2_price"] == 359.0


def test_latest_serializer_carries_active_stop_price():
    # Live trailing stop (engine PR #163): the dashboard detail reads
    # active_stop_price verbatim and falls back to play_stop while null.
    from routes.signals import _signals_json_from_supabase_rows

    rows = _signals_json_from_supabase_rows([{
        "id": "googl-1209",
        "stock": "GOOGL",
        "price": 284.465,
        "status": "TP2",
        "play_entry": 284.465,
        "play_tp1": 282.465,
        "play_tp2": 280.865,
        "play_tp3": 278.465,
        "play_stop": 286.065,
        "active_stop_price": 283.47,
        "play_logged_at": "2026-12-09T15:10:30",
    }])
    assert len(rows) == 1
    out = rows[0]
    assert out["active_stop_price"] == 283.47
    assert out["play_stop"] == 286.065


def test_latest_serializer_leaves_active_stop_price_null_when_absent():
    from routes.signals import _signals_json_from_supabase_rows

    rows = _signals_json_from_supabase_rows([{
        "id": "sig-3",
        "stock": "SPY",
        "price": 600.0,
        "status": "Open",
    }])
    assert len(rows) == 1
    assert rows[0]["active_stop_price"] is None


def test_latest_serializer_leaves_play_fields_null_when_absent():
    from routes.signals import _signals_json_from_supabase_rows

    rows = _signals_json_from_supabase_rows([{
        "id": "sig-3",
        "stock": "SPY",
        "price": 600.0,
        "status": "Open",
    }])
    assert len(rows) == 1
    out = rows[0]
    assert out["play_entry"] is None
    assert out["play_tp1"] is None
    assert out["play_tp2"] is None
    assert out["play_tp3"] is None
    assert out["play_stop"] is None
    assert out["play_logged_at"] is None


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
