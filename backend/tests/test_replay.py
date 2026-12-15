# harness-visible:2026-09-30T00:00:00Z
"""Tests for the trade replay intraday bars route (/api/replay/bars)."""
import json
from datetime import date, timedelta

RECENT = (date.today() - timedelta(days=7)).isoformat()
RECENT_NEXT = (date.today() - timedelta(days=6)).isoformat()


def test_replay_bars_rejects_bad_symbol(client):
    res = client.get("/api/replay/bars?symbol=TOOLONG!!&date=2026-09-28")
    assert res.status_code == 400


def test_replay_bars_rejects_bad_date(client):
    res = client.get("/api/replay/bars?symbol=TSLA&date=not-a-date")
    assert res.status_code == 400


def test_replay_bars_rejects_future_date(client):
    res = client.get("/api/replay/bars?symbol=TSLA&date=2099-01-01")
    assert res.status_code == 400


def test_replay_bars_rejects_ancient_date(client):
    # Yahoo 1m history covers ~60 days; anything older fails fast.
    res = client.get("/api/replay/bars?symbol=TSLA&date=2020-01-02")
    assert res.status_code == 404


def test_replay_bars_serves_cached_day(client, tmp_path, monkeypatch):
    import routes.replay as replay_module

    monkeypatch.setattr(replay_module, "CACHE_DIR", str(tmp_path))
    payload = {
        "symbol": "TSLA",
        "date": RECENT,
        "source": "yahoo-1m",
        "bars": [
            [1759090200000, 440.10, 440.50, 439.80, 440.20, 1000],
            [1759090260000, 440.20, 440.60, 440.00, 440.55, 1200],
        ],
        "fetched_at": 1759090200,
        "cached": False,
    }
    (tmp_path / f"TSLA_{RECENT}.json").write_text(json.dumps(payload))

    res = client.get(f"/api/replay/bars?symbol=tsla&date={RECENT}")
    assert res.status_code == 200
    body = res.get_json()
    assert body["symbol"] == "TSLA"
    assert body["date"] == RECENT
    assert body["cached"] is True
    assert len(body["bars"]) == 2
    assert body["bars"][0] == [1759090200000, 440.10, 440.50, 439.80, 440.20, 1000]


def test_replay_bars_rate_limits_yahoo_burst(client, tmp_path, monkeypatch):
    import time

    import routes.replay as replay_module

    monkeypatch.setattr(replay_module, "CACHE_DIR", str(tmp_path))
    monkeypatch.setattr(replay_module, "FETCH_BURST", 2)
    now = time.time()
    monkeypatch.setattr(replay_module, "_fetch_times", [now, now])
    # A date with no cache forces a live fetch, which must be refused.
    res = client.get(f"/api/replay/bars?symbol=TSLA&date={RECENT_NEXT}")
    assert res.status_code == 429
