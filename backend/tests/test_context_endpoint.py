# harness-visible:2026-07-01T06:30:00Z
"""Flask test client smoke tests for POST /api/signals/context.

Uses unique trade_id and isolated contract keys per test so polluted
signals.db rows cannot steal row matches.
"""

import json
import os
import sys
import uuid
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ.setdefault("SIGNAL_API_KEY", "test-key-signal-context")
os.environ.setdefault("FLASK_SECRET_KEY", "pytest-flask-secret-key")
os.environ["CONTEXT_POLISH_ENABLED"] = "false"

import main_flask as app_module  # noqa: E402


@pytest.fixture
def client():
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as c:
        yield c


def test_context_patch_unauthorized(client):
    res = client.post("/api/signals/context", json={"stock": "NVDA", "strike": 150})
    assert res.status_code == 401


def test_context_patch_missing_row_returns_202(client):
    res = client.post(
        "/api/signals/context",
        headers={"X-Api-Key": "test-key-signal-context"},
        json={
            "stock": "ZZZZ",
            "strike": 1.23,
            "expiry": "2099-01-01",
            "context": {
                "ticker": "ZZZZ",
                "direction": "CALL",
                "setup": {"type": "call_momentum", "label": "Call Momentum Signal"},
                "frame": {"frame_type": "week", "weekday_label": "Monday"},
            },
        },
    )
    assert res.status_code == 202
    body = res.get_json()
    assert body.get("ok") is False


def test_context_patch_merges_when_sqlite_row_exists(client):
    trade_id = f"pytest-trade-{uuid.uuid4().hex[:12]}"
    conn = app_module.sqlite3.connect("signals.db")
    c = conn.cursor()
    c.execute(
        '''INSERT INTO signals
           (stock, price, vwap, mfi, contract_type, strike_price, premium, expiration, volume, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
        ("NVDA", 148.0, 147.0, 70.0, "Call", 150.0, 3.5, "2026-07-04", 100, "Open"),
    )
    conn.commit()
    signal_id = c.lastrowid
    conn.close()

    res = client.post(
        "/api/signals/context",
        headers={"X-Api-Key": "test-key-signal-context"},
        json={
            "stock": "NVDA",
            "strike": 150.0,
            "expiry": "2026-07-04",
            "trade_id": trade_id,
            "context": {
                "ticker": "NVDA",
                "direction": "CALL",
                "setup": {"type": "call_momentum", "label": "Call Momentum Signal"},
                "frame": {"frame_type": "week", "weekday_label": "Wednesday", "vs_prior_session_pct": 1.8},
            },
        },
    )
    assert res.status_code == 200
    body = res.get_json()
    assert body.get("ok") is True
    assert "story_draft" in body
    assert "NVDA" in body["story_draft"]
    assert body.get("match") in ("matched_window", "matched_trade_id", "matched_trade_id_new")
    assert body.get("signal_id") == signal_id

    conn = app_module.sqlite3.connect("signals.db")
    c = conn.cursor()
    c.execute("SELECT context_json FROM signals WHERE id = ?", (signal_id,))
    row = c.fetchone()
    conn.close()
    ctx = json.loads(row[0])
    assert ctx.get("story_draft")
    assert ctx.get("story_member")
    assert ctx.get("trade_id") == trade_id


def test_context_patch_retry_matches_trade_id(client):
    trade_id = f"meta-trade-{uuid.uuid4().hex[:12]}"
    # Isolated contract keys so polluted signals.db rows cannot steal the match.
    stock = f"Z{uuid.uuid4().hex[:4].upper()}"
    strike = round(900.0 + (uuid.uuid4().int % 5000) / 100.0, 2)
    expiry = "2099-12-31"
    conn = app_module.sqlite3.connect("signals.db")
    c = conn.cursor()
    inserted_ids = []
    for _ in range(2):
        c.execute(
            '''INSERT INTO signals
               (stock, price, vwap, mfi, contract_type, strike_price, premium, expiration, volume, status)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
            (stock, 500.0, 498.0, 65.0, "Call", strike, 4.0, expiry, 80, "Open"),
        )
        inserted_ids.append(c.lastrowid)
    first_id, second_id = inserted_ids[0], inserted_ids[1]
    c.execute(
        "UPDATE signals SET context_json = ? WHERE id = ?",
        (json.dumps({"trade_id": trade_id, "story_draft": "seed"}), first_id),
    )
    conn.commit()
    conn.close()

    res = client.post(
        "/api/signals/context",
        headers={"X-Api-Key": "test-key-signal-context"},
        json={
            "stock": stock,
            "strike": strike,
            "expiry": expiry,
            "trade_id": trade_id,
            "context": {
                "ticker": stock,
                "direction": "CALL",
                "setup": {"type": "call_momentum", "label": "Call Momentum Signal"},
                "frame": {"frame_type": "week", "weekday_label": "Wednesday"},
            },
        },
    )
    assert res.status_code == 200
    body = res.get_json()
    assert body.get("match") == "matched_trade_id"
    assert body.get("signal_id") == first_id
    assert body.get("signal_id") != second_id