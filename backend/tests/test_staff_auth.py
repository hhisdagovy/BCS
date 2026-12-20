"""Deactivation has to revoke staff in Flask too.

This is the Python copy of bcs_is_staff_user() and _shared/staff.ts. Before
December 19th, 2026 it checked role alone and let a bcs_site_staff row win
outright, so a departed employee kept staff access while their login worked.
"""

from types import SimpleNamespace

import pytest

from app_state import state
from routes.auth import _supabase_staff_from_token
from tests.fake_supabase import FakeSupabase


@pytest.fixture
def staff_db(monkeypatch):
    client = FakeSupabase()
    client.auth = SimpleNamespace(
        get_user=lambda token: SimpleNamespace(user=SimpleNamespace(id=token))
    )
    monkeypatch.setattr(state, "supabase", client)
    return client


def _seed(client, profile=None, site_staff=False):
    if profile:
        client._store["profiles"] = [profile]
    if site_staff:
        client._store["bcs_site_staff"] = [{"user_id": "u1"}]


def test_active_admin_passes(staff_db):
    _seed(staff_db, {"id": "u1", "role": "admin", "active": True})
    assert _supabase_staff_from_token("u1") is True


def test_deactivated_admin_loses_staff_even_with_site_staff_row(staff_db):
    _seed(staff_db, {"id": "u1", "role": "admin", "active": False}, site_staff=True)
    assert _supabase_staff_from_token("u1") is False


def test_site_staff_without_crm_profile_passes(staff_db):
    _seed(staff_db, site_staff=True)
    assert _supabase_staff_from_token("u1") is True


def test_rep_and_member_do_not_pass(staff_db):
    _seed(staff_db, {"id": "u1", "role": "senior_rep", "active": True})
    assert _supabase_staff_from_token("u1") is False
    assert _supabase_staff_from_token("nobody") is False
