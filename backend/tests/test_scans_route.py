"""Tests for the labelled lifetime scan counter.

The total is an estimated pre-record base plus scans recorded line by line
since 2026-09-11. The route publishes aggregates only: a per-symbol
breakdown would leak which name held a position over a holiday.
"""

import os
from datetime import datetime
from zoneinfo import ZoneInfo

import routes.scans as scans

ET = ZoneInfo("America/New_York")
BASE = scans.ESTIMATED_BASE
REC = scans._RECORDED_BASE_SCANS


def _line(symbol="AAA", reason="ok", bar="2026-12-18T10:00:00-05:00"):
    return (f"DEBUG_RUN symbol={symbol} strategy_interval=10m "
            f"latest_bar_ts={bar} reason={reason} rows=40")


def _write(tmp_path, date, lines, mtime=None):
    path = tmp_path / f"screener_debug_{date}.log"
    path.write_text("".join(line + "\n" for line in lines))
    if mtime is not None:
        os.utime(path, (mtime, mtime))
    return path


def test_base_alone_before_any_newer_session(tmp_path):
    now = datetime(2026, 12, 18, 8, 0, tzinfo=ET)
    assert scans.scan_payload(now=now, directory=str(tmp_path)) == {
        "total": BASE + REC, "recorded": REC, "estimated_base": BASE,
        "recorded_since": "2026-09-11", "session_date": "2026-12-17",
        "live": False,
    }


def test_new_scans_tick_the_total_and_only_ok_counts(tmp_path):
    now = datetime(2026, 12, 18, 10, 12, tzinfo=ET)
    _write(tmp_path, "2026-12-18", [
        _line("AAA"), _line("BBB"), _line("AAA"),  # repeat bar: distinct run
        _line("CCC", reason="warmup_not_ready"),
        _line("DDD", reason="stale_latest_bar"),
        "some other log line",
    ], mtime=now.timestamp() - 60)
    payload = scans.scan_payload(now=now, directory=str(tmp_path))
    assert payload["recorded"] == REC + 3
    assert payload["total"] == BASE + REC + 3
    assert payload["session_date"] == "2026-12-18"
    assert payload["live"] is True


def test_quiet_file_is_not_live(tmp_path):
    now = datetime(2026, 12, 18, 15, 0, tzinfo=ET)
    _write(tmp_path, "2026-12-18", [_line()], mtime=now.timestamp() - 7200)
    assert scans.scan_payload(now=now, directory=str(tmp_path))["live"] is False


def test_holiday_and_old_and_future_files_ignored(tmp_path):
    now = datetime(2026, 12, 25, 12, 0, tzinfo=ET)
    _write(tmp_path, "2026-12-17", [_line()] * 999)   # inside the base
    _write(tmp_path, "2026-12-25", [_line(reason="stale_latest_bar")] * 28)
    _write(tmp_path, "2026-12-28", [_line()] * 50)    # future
    payload = scans.scan_payload(now=now, directory=str(tmp_path))
    assert payload["recorded"] == REC
    assert payload["session_date"] == "2026-12-17"


def test_partial_last_line_never_counts(tmp_path):
    now = datetime(2026, 12, 18, 10, 12, tzinfo=ET)
    path = _write(tmp_path, "2026-12-18", [_line()], mtime=now.timestamp())
    with open(path, "a") as f:
        f.write(_line("BBB"))  # caught mid-append, no newline
    assert scans.scan_payload(now=now, directory=str(tmp_path))["recorded"] == REC + 1


def test_format_change_fields_not_required(tmp_path):
    now = datetime(2026, 12, 18, 10, 12, tzinfo=ET)
    _write(tmp_path, "2026-12-18", [
        "DEBUG_RUN symbol=AAA strategy_interval=10m "
        "latest_bar_ts=2026-12-18T10:00:00-05:00 reason=ok",
        _line("BBB") + " session_bars=3 vwap_credible=1 future_field=x",
    ], mtime=now.timestamp())
    assert scans.scan_payload(now=now, directory=str(tmp_path))["recorded"] == REC + 2


def test_route_publishes_aggregates_only(client, tmp_path, monkeypatch):
    _write(tmp_path, "2026-12-18", [_line()])
    monkeypatch.setattr(scans, "SCAN_DEBUG_DIR", str(tmp_path))
    monkeypatch.setattr(
        scans, "_now_et", lambda: datetime(2026, 12, 18, 18, 0, tzinfo=ET)
    )
    scans._cache.update({"at": 0.0, "payload": None})
    res = client.get("/api/scans/total")
    assert res.status_code == 200
    assert set(res.get_json()) == {
        "total", "recorded", "estimated_base", "recorded_since",
        "session_date", "live",
    }
    scans._cache.update({"at": 0.0, "payload": None})


def test_missing_directory_is_503(client, tmp_path, monkeypatch):
    monkeypatch.setattr(scans, "SCAN_DEBUG_DIR", str(tmp_path / "nope"))
    scans._cache.update({"at": 0.0, "payload": None})
    assert client.get("/api/scans/total").status_code == 503
