"""Tests for the public scan counter route.

The counter counts engine decision rows, one per scan. It must publish
only the count, the session date, and whether the session is live, because
the rows underneath carry gate verdicts and live-versus-shadow status.
"""

import json
from datetime import datetime
from zoneinfo import ZoneInfo

import routes.scans as scans

ET = ZoneInfo("America/New_York")


def _write_day(tmp_path, date, per_symbol):
    for symbol, timestamps in per_symbol.items():
        lines = [
            json.dumps({"ts_utc": ts, "symbol": symbol, "final_decision": "x"})
            for ts in timestamps
        ]
        (tmp_path / f"{symbol}_{date}.jsonl").write_text("\n".join(lines) + "\n")


def test_counts_decision_rows_across_symbols(tmp_path):
    _write_day(tmp_path, "2026-12-17", {
        "AAA": ["2026-12-17T15:00:00+00:00", "2026-12-17T15:10:00+00:00"],
        "BBB": ["2026-12-17T15:05:00+00:00"],
    })
    now = datetime(2026, 12, 17, 10, 12, tzinfo=ET)
    assert scans.scan_payload(now=now, directory=str(tmp_path)) == {
        "scans": 3, "session_date": "2026-12-17", "live": True,
    }


def test_weekend_serves_last_session(tmp_path):
    _write_day(tmp_path, "2026-12-17", {"AAA": ["2026-12-17T20:40:00+00:00"]})
    now = datetime(2026, 12, 19, 12, 0, tzinfo=ET)  # Saturday
    assert scans.scan_payload(now=now, directory=str(tmp_path)) == {
        "scans": 1, "session_date": "2026-12-17", "live": False,
    }


def test_quiet_today_is_not_live(tmp_path):
    # Half day: scans end early, so the session isn't live at 3pm.
    _write_day(tmp_path, "2026-11-27", {"AAA": ["2026-11-27T18:00:00+00:00"]})
    now = datetime(2026, 11, 27, 15, 0, tzinfo=ET)
    payload = scans.scan_payload(now=now, directory=str(tmp_path))
    assert payload["live"] is False
    assert payload["session_date"] == "2026-11-27"


def test_partial_line_never_counts(tmp_path):
    _write_day(tmp_path, "2026-12-17", {"AAA": ["2026-12-17T15:00:00+00:00"]})
    with open(tmp_path / "AAA_2026-12-17.jsonl", "a") as f:
        f.write('{"ts_utc": "2026-12-17T15:10')  # caught mid-write
    now = datetime(2026, 12, 17, 10, 12, tzinfo=ET)
    assert scans.scan_payload(now=now, directory=str(tmp_path))["scans"] == 1


def test_empty_today_falls_back(tmp_path):
    _write_day(tmp_path, "2026-12-16", {"AAA": ["2026-12-16T20:40:00+00:00"]})
    (tmp_path / "AAA_2026-12-17.jsonl").write_text("")
    now = datetime(2026, 12, 17, 8, 0, tzinfo=ET)
    assert scans.scan_payload(now=now, directory=str(tmp_path))["session_date"] == "2026-12-16"


def test_route_publishes_only_three_fields(client, tmp_path, monkeypatch):
    _write_day(tmp_path, "2026-12-17", {"AAA": ["2026-12-17T20:40:00+00:00"]})
    monkeypatch.setattr(scans, "SCAN_DECISIONS_DIR", str(tmp_path))
    monkeypatch.setattr(
        scans, "_now_et", lambda: datetime(2026, 12, 17, 18, 0, tzinfo=ET)
    )
    scans._cache.update({"at": 0.0, "payload": None})
    res = client.get("/api/scans/today")
    assert res.status_code == 200
    assert res.get_json() == {
        "scans": 1, "session_date": "2026-12-17", "live": False,
    }
    scans._cache.update({"at": 0.0, "payload": None})


def test_route_missing_directory_is_503(client, tmp_path, monkeypatch):
    monkeypatch.setattr(scans, "SCAN_DECISIONS_DIR", str(tmp_path / "nope"))
    scans._cache.update({"at": 0.0, "payload": None})
    assert client.get("/api/scans/today").status_code == 503
