# harness-visible:2026-11-25T18:00:00Z
"""Tests for the dark-pool data routes.

/api/darkpool is the 20-symbol feed used by the dashboard section and the
dashboard preview. /api/darkpool/sweep and /api/darkpool/sweep-history are
the 1,506-symbol sweep feed and its 30-day history for the member page.
The sweep routes must never change what /api/darkpool returns.
"""

import json

import routes.darkpool as darkpool


def _write(tmp_path, name, payload):
    path = tmp_path / name
    path.write_text(json.dumps(payload))
    return str(path)


def test_darkpool_serves_20_symbol_file(client, tmp_path, monkeypatch):
    payload = {
        "generated_at": "2026-11-24T08:49:18-0500",
        "symbols": {
            "SPY": {"price": 718.78, "dark_pool_activity_pct": -3.51},
        },
    }
    monkeypatch.setattr(darkpool, "DARKPOOL_PATH", _write(tmp_path, "dp.json", payload))
    res = client.get("/api/darkpool")
    assert res.status_code == 200
    assert res.get_json() == payload


def test_sweep_route_serves_sweep_file(client, tmp_path, monkeypatch):
    payload = {
        "generated_at": "2026-11-24T19:16:39-0500",
        "universe": {"large": 503, "mid": 400, "small": 603},
        "symbols": {
            "AAPL": {"bucket": "large", "dark_pool_activity_pct": 10.36},
            "FORM": {"bucket": "small", "dark_pool_activity_pct": 115.52},
        },
    }
    monkeypatch.setattr(
        darkpool, "DARKPOOL_SWEEP_PATH", _write(tmp_path, "sweep.json", payload)
    )
    res = client.get("/api/darkpool/sweep")
    assert res.status_code == 200
    assert res.get_json() == payload


def test_sweep_history_route_serves_history_file(client, tmp_path, monkeypatch):
    payload = {
        "generated_at": "2026-11-25T18:03:28+0000",
        "days": 30,
        "symbols": {
            "AAPL": [
                {"date": "2026-11-23", "dark_shares": 17120337,
                 "dark_pool_activity_pct": 10.36},
            ],
        },
    }
    monkeypatch.setattr(
        darkpool,
        "DARKPOOL_SWEEP_HISTORY_PATH",
        _write(tmp_path, "history.json", payload),
    )
    res = client.get("/api/darkpool/sweep-history")
    assert res.status_code == 200
    assert res.get_json() == payload


def test_sweep_routes_missing_file_is_503(client, tmp_path, monkeypatch):
    monkeypatch.setattr(darkpool, "DARKPOOL_SWEEP_PATH", str(tmp_path / "nope.json"))
    monkeypatch.setattr(
        darkpool, "DARKPOOL_SWEEP_HISTORY_PATH", str(tmp_path / "nope2.json")
    )
    assert client.get("/api/darkpool/sweep").status_code == 503
    assert client.get("/api/darkpool/sweep-history").status_code == 503


def test_sweep_route_malformed_file_is_502(client, tmp_path, monkeypatch):
    bad = tmp_path / "bad.json"
    bad.write_text("{not json")
    monkeypatch.setattr(darkpool, "DARKPOOL_SWEEP_PATH", str(bad))
    assert client.get("/api/darkpool/sweep").status_code == 502
