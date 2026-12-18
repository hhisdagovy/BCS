"""Tests for the public iceberg stats route.

The scrub is the point of these tests. Intraday alert and gate counts
are approved for the homepage only because they carry no symbol,
direction, strike, premium, or per-symbol breakdown, so the exact
field list gets asserted here and a poisoned publisher file has to
come out clean.
"""

import json
from datetime import datetime
from zoneinfo import ZoneInfo

import routes.iceberg as iceberg

ET = ZoneInfo("America/New_York")

SCANS = {
    "total": 82562, "recorded": 47962, "estimated_base": 34600,
    "recorded_since": "2026-09-11", "session_date": "2026-12-17",
    "live": False,
}

# Forge's corrected December 17th, as the publisher wrote it.
PUBLISHED = {
    "schema_version": 1,
    "generated_at_et": "2026-12-18T00:46:11.772811-05:00",
    "session": {
        "date": "2026-12-17", "state": "final", "scans": 716,
        "entries_allowed": 274, "entry_location_vetoes": 23,
        "weekly_gate_suppressions": 35, "candidates": 6, "alerts": 1,
    },
    "scans": {"today": 716, "refused_total": 115, "refused_since": "2026-09-11"},
    "prints": {
        "engine_names_total": 2673240, "names": 20,
        "session_date": "2026-12-17", "as_of_et": "2026-12-17T16:20:00-05:00",
        "final": False, "estimate": True,
    },
    "sweep": {"symbols": 1506, "history_days_per_symbol": 30, "date": "2026-12-17"},
    "book": {
        "variant_open": 0, "variant_closed": 1788, "variant_fires": 137,
        "managed_trades": 484, "managed_trades_as_of": "2026-12-17",
        "as_of": "2026-12-17",
    },
    "fleet": {"shadow_engines": 9, "observers": 6, "as_of": "2026-12-17"},
    "build": {
        "tests": 1585, "tests_as_of": "2026-12-17", "trading_days": 404,
        "months": 21, "sunday_reviews": 12, "sunday_reviews_as_of": "2026-12-13",
    },
}


def _write(tmp_path, data):
    path = tmp_path / "iceberg_stats.json"
    path.write_text(json.dumps(data))
    return str(path)


def _payload(tmp_path, data=PUBLISHED, scans=SCANS,
             now=datetime(2026, 12, 18, 9, 11, tzinfo=ET)):
    return iceberg.iceberg_payload(
        now=now, stats_file=_write(tmp_path, data), scans=scans)


def test_exact_field_list(tmp_path):
    payload = _payload(tmp_path)
    assert set(payload) == {
        "market", "scans", "session", "prints", "sweep", "book",
        "fleet", "build",
    }
    assert set(payload["market"]) == {"state", "as_of_et", "session_date"}
    assert set(payload["scans"]) == {
        "total", "recorded", "estimated_base", "recorded_since",
        "session_date", "live", "today", "refused_total", "refused_since",
    }
    for group, fields in iceberg._FIELDS.items():
        assert set(payload[group]) == set(fields), group


def test_corrected_december_17th_holds(tmp_path):
    payload = _payload(tmp_path)
    assert payload["session"]["scans"] == 716
    assert payload["session"]["alerts"] == 1
    assert payload["book"]["variant_closed"] == 1788
    assert payload["book"]["variant_fires"] == 137
    assert payload["market"] == {
        "state": "closed",
        "as_of_et": "2026-12-18T00:46:11.772811-05:00",
        "session_date": "2026-12-17",
    }
    assert payload["scans"]["live"] is False


def test_poisoned_file_comes_out_aggregate(tmp_path):
    data = json.loads(json.dumps(PUBLISHED))
    data["session"]["symbol"] = "SPY"
    data["session"]["alerts_by_symbol"] = {"SPY": 1}
    data["book"]["variant_dollars"] = 12345
    data["prints"]["vendor"] = "someone"
    data["scans"]["today"] = "716"  # wrong shape drops, never coerces
    data["fleet"]["shadow_engines"] = True
    data["secret_group"] = {"strike": 600}
    payload = _payload(tmp_path, data=data)
    flat = json.dumps(payload)
    for leak in ("SPY", "strike", "vendor", "dollars", "secret_group"):
        assert leak not in flat
    assert "today" not in payload["scans"]
    assert "shadow_engines" not in payload["fleet"]


def test_stale_session_never_poses_as_today(tmp_path):
    scans = {**SCANS, "total": 82600, "recorded": 48000,
             "session_date": "2026-12-18", "live": True}
    payload = _payload(
        tmp_path, scans=scans,
        now=datetime(2026, 12, 18, 9, 35, tzinfo=ET))
    assert payload["market"]["state"] == "open"
    assert payload["market"]["session_date"] == "2026-12-18"
    assert "session" not in payload
    assert "today" not in payload["scans"]
    assert payload["book"]["variant_closed"] == 1788  # dated book stays


def test_live_session_opens_the_market(tmp_path):
    data = json.loads(json.dumps(PUBLISHED))
    data["session"].update(date="2026-12-18", state="live", scans=38,
                           candidates=0, alerts=0)
    data["scans"]["today"] = 38
    scans = {**SCANS, "session_date": "2026-12-18", "live": True}
    payload = _payload(
        tmp_path, data=data, scans=scans,
        now=datetime(2026, 12, 18, 9, 41, tzinfo=ET))
    assert payload["market"]["state"] == "open"
    assert payload["session"]["alerts"] == 0  # a zero day stays zero
    assert payload["scans"]["live"] is True


def test_missing_publisher_still_serves_real_scans(tmp_path):
    payload = iceberg.iceberg_payload(
        now=datetime(2026, 12, 18, 9, 11, tzinfo=ET),
        stats_file=str(tmp_path / "gone.json"), scans=SCANS)
    assert payload["scans"]["total"] == 82562
    assert "session" not in payload


def test_nothing_readable_refuses(tmp_path):
    assert iceberg.iceberg_payload(
        now=datetime(2026, 12, 18, 9, 11, tzinfo=ET),
        stats_file=str(tmp_path / "gone.json"), scans=None) is None
