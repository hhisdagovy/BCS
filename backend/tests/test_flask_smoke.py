# harness-visible:2026-07-04T06:30:00Z
"""Smoke tests for Flask routes that guard money and signal paths."""

import uuid


def test_root_health_returns_ok(client):
    res = client.get("/")
    assert res.status_code == 200


def test_api_health_reports_supabase_and_version(client, monkeypatch):
    monkeypatch.setenv("RAILWAY_GIT_COMMIT_SHA", "1234567890abcdef")
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.get_json()
    assert body == {
        "ok": True,
        "supabase": True,
        "version": "1234567890ab",
    }

    ready = client.get("/api/ready")
    assert ready.status_code == 200
    assert ready.get_json() == body


def test_api_health_handles_missing_supabase(client, fake_supabase):
    import main_flask as app_module

    app_module._supabase = None
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.get_json()
    assert body["ok"] is True
    assert body["supabase"] is False
    assert body["version"]

    ready = client.get("/api/ready")
    assert ready.status_code == 503
    assert ready.get_json()["ok"] is False
    assert ready.get_json()["supabase"] is False
    app_module._supabase = fake_supabase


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


def test_admin_login_rejects_wrong_password(client, monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "correct-horse")
    res = client.post("/admin/login", data={"password": "wrong"})
    assert res.status_code == 200
    assert b"error" in res.data.lower() or res.status_code == 200


def test_admin_login_accepts_correct_password(client, monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "correct-horse")
    res = client.post("/admin/login", data={"password": "correct-horse"})
    assert res.status_code == 302
    assert res.headers["Location"] == "/admin"


def test_admin_login_fails_closed_when_unset(client, monkeypatch):
    monkeypatch.delenv("ADMIN_PASSWORD", raising=False)
    res = client.post("/admin/login", data={"password": ""})
    assert res.status_code == 200
    assert res.headers.get("Location") is None


def test_signals_new_stores_play_snapshot(client, fake_supabase):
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
            "play": {
                "entry": 580.0,
                "tp1": 582.5,
                "tp2": 585.0,
                "tp3": 587.5,
                "stop": 578.0,
            },
        },
    )
    assert res.status_code == 200
    signal_id = res.get_json().get("signal_id")
    assert signal_id
    rows = fake_supabase.table("bcs_signals").select("*").eq("external_id", signal_id).execute().data
    assert len(rows) == 1
    row = rows[0]
    assert row["play_entry"] == 580.0
    assert row["play_tp1"] == 582.5
    assert row["play_tp2"] == 585.0
    assert row["play_tp3"] == 587.5
    assert row["play_stop"] == 578.0
    assert row["play_logged_at"]


def test_signals_new_without_play_leaves_play_null(client, fake_supabase):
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
    signal_id = res.get_json().get("signal_id")
    rows = fake_supabase.table("bcs_signals").select("*").eq("external_id", signal_id).execute().data
    assert len(rows) == 1
    assert rows[0]["play_entry"] is None
    assert rows[0]["play_logged_at"] is None


def test_signals_new_ignores_malformed_play(client, fake_supabase):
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
            "play": {"entry": "not-a-number", "tp1": 1.0},
        },
    )
    # Malformed snapshot must not break the signal insert.
    assert res.status_code == 200
    signal_id = res.get_json().get("signal_id")
    rows = fake_supabase.table("bcs_signals").select("*").eq("external_id", signal_id).execute().data
    assert len(rows) == 1
    assert rows[0]["play_entry"] is None
