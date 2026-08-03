# harness-visible:2026-07-04T06:30:00Z
"""Flask test client smoke tests for POST /api/signals/context."""

import json
import uuid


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


def test_context_patch_merges_when_supabase_row_exists(client, fake_supabase):
    trade_id = f"pytest-trade-{uuid.uuid4().hex[:12]}"
    row = fake_supabase.seed_signal(
        stock="NVDA",
        strike=150.0,
        expiration="2026-07-04",
        external_id=trade_id,
        price=148.0,
        vwap=147.0,
        mfi=70.0,
        contract_type="Call",
        premium=3.5,
    )
    signal_id = row["id"]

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
    assert body.get("match") in ("matched_external_id", "matched_trade_id", "matched_trade_id_new", "matched_window")
    assert body.get("signal_id") == signal_id

    stored = fake_supabase.table("bcs_signals").select("*").eq("id", signal_id).execute().data[0]
    ctx = stored["context_json"]
    if isinstance(ctx, str):
        ctx = json.loads(ctx)
    assert ctx.get("story_draft")
    assert ctx.get("story_member")
    assert ctx.get("trade_id") == trade_id


def test_context_patch_retry_matches_trade_id(client, fake_supabase):
    trade_id = f"meta-trade-{uuid.uuid4().hex[:12]}"
    stock = f"Z{uuid.uuid4().hex[:4].upper()}"
    strike = round(900.0 + (uuid.uuid4().int % 5000) / 100.0, 2)
    expiry = "2099-12-31"

    first = fake_supabase.seed_signal(
        stock=stock,
        strike=strike,
        expiration=expiry,
        contract_type="Call",
        context_json={"trade_id": trade_id, "story_draft": "seed"},
    )
    fake_supabase.seed_signal(
        stock=stock,
        strike=strike,
        expiration=expiry,
        contract_type="Call",
    )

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
    assert body.get("signal_id") == first["id"]