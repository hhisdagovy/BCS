# harness-visible:2026-07-04T06:30:00Z
"""Shared pytest fixtures for backend tests."""

import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ.setdefault("SIGNAL_API_KEY", "test-key-signal-context")
os.environ.setdefault("FLASK_SECRET_KEY", "pytest-flask-secret-key")
os.environ.setdefault("TELEGRAM_WEBHOOK_SECRET", "pytest-telegram-secret")
os.environ["CONTEXT_POLISH_ENABLED"] = "false"

from tests.fake_supabase import FakeSupabase  # noqa: E402

import main_flask as app_module  # noqa: E402


@pytest.fixture
def fake_supabase():
    client = FakeSupabase()
    app_module._supabase = client
    yield client
    app_module._supabase = None


@pytest.fixture
def client(fake_supabase):
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as c:
        yield c