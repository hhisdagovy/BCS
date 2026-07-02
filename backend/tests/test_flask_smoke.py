# harness-visible:2026-07-01T06:30:00Z
"""Smoke tests for Flask routes that guard money and signal paths."""

import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ.setdefault("SIGNAL_API_KEY", "test-key-flask-smoke")
os.environ.setdefault("FLASK_SECRET_KEY", "pytest-flask-secret-key")
os.environ.setdefault("TELEGRAM_WEBHOOK_SECRET", "pytest-telegram-secret")
os.environ["CONTEXT_POLISH_ENABLED"] = "false"

import main_flask as app_module  # noqa: E402


@pytest.fixture
def client():
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as c:
        yield c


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


def test_telegram_webhook_rejects_wrong_secret(client):
    res = client.post(
        "/telegram/webhook",
        headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"},
        json={"update_id": 1},
    )
    assert res.status_code == 401