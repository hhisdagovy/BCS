"""The whitelist is the point: only closed shadow trades, exact fields."""
import json

import routes.shadow_latest as sl

TRADE = {
    "symbol": "COIN", "shadow": True, "status": "closed",
    "setup_title": "Put Momentum", "contract_type": "put", "strike": 98.5,
    "expiry": "2026-12-18", "entry_at_et": "2026-12-14T10:13:00-05:00",
    "exit_at_et": "2026-12-17T10:03:03-05:00",
    "underlying_at_entry": 97.04, "underlying_at_exit": 90.0,
    "premium_at_entry": 4.575, "premium_at_exit": 7.475,
    "premium_provenance": {"entry": {"kind": "recorded"},
                           "exit": {"kind": "estimate"}},
    "targets_at_entry": {"tp1": 94.0}, "initial_stop": 100.0,
    "active_stop_at_exit": 95.0, "exit_reason": "Trailing Stop Hit",
    "computed_pnl_per_contract": 290.0,
    "threshold": 0.8, "live_channel": -100123,
}


def _write(tmp_path, trades):
    p = tmp_path / "t.json"
    p.write_text(json.dumps({"schema_version": 1,
                             "generated_at_et": "2026-12-18T23:41:39-05:00",
                             "trades": trades}))
    return str(p)


def test_exact_fields_and_estimate_label_kept(tmp_path):
    out = sl.shadow_latest_payload(_write(tmp_path, {"COIN": TRADE}))
    assert set(out["trades"]["COIN"]) == set(sl._FIELDS)
    assert out["trades"]["COIN"]["premium_provenance"]["exit"]["kind"] == "estimate"
    assert set(out["trades"]) == set(sl._SYMBOLS)
    assert out["trades"]["NVDA"] is None


def test_live_or_open_trade_never_passes(tmp_path):
    live = {**TRADE, "shadow": False}
    opened = {**TRADE, "symbol": "NVDA", "status": "open"}
    out = sl.shadow_latest_payload(_write(tmp_path, {"COIN": live, "NVDA": opened,
                                                      "TSLA": TRADE}))
    assert out["trades"]["COIN"] is None and out["trades"]["NVDA"] is None
    assert "TSLA" not in out["trades"]


def test_missing_file_refuses(tmp_path):
    assert sl.shadow_latest_payload(str(tmp_path / "nope.json")) is None
