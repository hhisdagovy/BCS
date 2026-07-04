# harness-visible:2026-07-04T06:30:00Z
"""Smoke tests for Flask routes that guard money and signal paths."""

import uuid


def test_root_health_returns_ok(client):
    res = client.get("/")
    assert res.status_code == 200


def test_signals_new_unauthorized_without_api_key(client):
    res = client.post("/api/signals/new", json={"stock": "SPY"})
    assert res.status_code == 401


def test_signals_new_rejects_invalid_api_key(client):
    res = client.post(
        "/api/signals/new",
        headers={"X-Api-Key": "wrong-key"},
        json={"stock": "SPY", "price": 1, "vwap": 1, "mfi": 50},
    )
    assert res.status_code == 401


def test_signals_new_writes_supabase_and_returns_uuid(client, fake_supabase):
    res = client.post(
        "/api/signals/new",
        headers={"X-Api-Key": "test-key-signal-context"},
        json={
            "stock": "SPY",
            "price": 580.0,
            "vwap": 579.0,
            "mfi": 55.0,
            "contract": {
                "type": "Call",
                "strike": 585.0,
                "premium": 2.5,
                "expiration": "2026-07-11",
                "volume": 100,
            },
        },
    )
    assert res.status_code == 200
    body = res.get_json()
    assert body.get("success") is True
    signal_id = body.get("signal_id")
    assert signal_id
    uuid.UUID(str(signal_id))
    rows = fake_supabase.table("bcs_signals").select("*").eq("external_id", signal_id).execute().data
    assert len(rows) == 1
    assert rows[0]["stock"] == "SPY"


def test_telegram_webhook_rejects_wrong_secret(client):
    res = client.post(
        "/telegram/webhook",
        headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"},
        json={"update_id": 1},
    )
    assert res.status_code == 401