"""Smoke tests for the modular Flask entrypoint."""

from pathlib import Path

import main_flask
from app_state import state


def test_main_entrypoint_stays_thin():
    entrypoint = Path(__file__).resolve().parents[1] / "main_flask.py"
    assert len(entrypoint.read_text().splitlines()) < 200


def test_routes_are_registered_from_domain_modules():
    assert main_flask.app.view_functions["create_signal"].__module__ == "routes.signals"
    assert main_flask.app.view_functions["patch_signal_context"].__module__ == "routes.context"
    assert main_flask.app.view_functions["morning_brief_ingest"].__module__ == "routes.briefing"


def test_supabase_assignment_compatibility(fake_supabase):
    assert main_flask._supabase is fake_supabase
    assert state.supabase is fake_supabase
