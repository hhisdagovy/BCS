# harness-visible:2026-11-30T16:00:00Z
"""Latest stored quote endpoint (live contract value, real quotes).

GET /api/signals/latest-quote?symbol=&strike=&expiry=&type= serves the
latest collector sweep row for one open contract, or {"quote": null}
when the store has nothing for it. The site models the value in that
case. The stored implied_volatility is a PERCENT (50.579 means
50.579%); sigma is the decimal the Black-Scholes pricer needs.
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

import routes.signals as signals_mod

AUTH = {'Authorization': 'Bearer test-member-token'}


@pytest.fixture(autouse=True)
def _entitled_member(monkeypatch):
    # The route asks the database which engines the caller holds. These
    # tests are about the store, so the caller holds TSLA; the access
    # decisions themselves live in test_signals_auth.py.
    monkeypatch.setattr(signals_mod, '_member_signal_tickers', lambda token: ['TSLA'])

ET = ZoneInfo('America/New_York')


def _row(ts_et, contract, direction, strike, expiry, bid, ask, last, iv):
    return {
        'ts_et': ts_et,
        'symbol': 'TSLA',
        'contract': contract,
        'direction': direction,
        'strike': strike,
        'expiry': expiry,
        'bid': bid,
        'ask': ask,
        'last': last,
        'implied_volatility': iv,
        'open_interest': 10.0,
        'volume': 5.0,
        'update_time': 1796071800000,
        'premium_source': 'snapshot',
        'event': 'sweep',
        'trade_id': '',
    }


def _ts(minutes_ago):
    return (datetime.now(ET) - timedelta(minutes=minutes_ago)).strftime('%Y-%m-%d %H:%M:%S')


def _write_store(tmp_path, rows):
    import json
    store = tmp_path / 'quote_store'
    store.mkdir()
    with open(store / 'TSLA_quotes.jsonl', 'w', encoding='utf-8') as f:
        for row in rows:
            f.write(json.dumps(row) + '\n')
    return str(store)


def test_latest_quote_returns_newest_match(client, tmp_path, monkeypatch):
    rows = [
        _row(_ts(10), 'TSLA261204C00410000', 'CALL', 410.0, '2026-12-04', 12.60, 12.80, 12.70, 45.0),
        _row(_ts(5), 'TSLA261204C00410000', 'CALL', 410.0, '2026-12-04', 12.70, 12.90, 12.80, 46.0),
        _row(_ts(2), 'TSLA261204C00415000', 'CALL', 415.0, '2026-12-04', 8.00, 8.20, 8.10, 44.0),
        _row(_ts(1), 'TSLA261204P00410000', 'PUT', 410.0, '2026-12-04', 9.00, 9.20, 9.10, 47.0),
    ]
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', _write_store(tmp_path, rows))
    r = client.get('/api/signals/latest-quote?symbol=TSLA&strike=410&expiry=2026-12-04&type=Call', headers=AUTH)
    assert r.status_code == 200
    q = r.get_json()['quote']
    assert q is not None
    assert q['contract'] == 'TSLA261204C00410000'
    assert q['mid'] == 12.80
    assert q['sigma'] == 0.46
    assert q['implied_volatility'] == 46.0
    assert q['source'] == 'stored'
    assert 4.0 <= q['age_min'] <= 6.0


def test_latest_quote_null_when_no_row_matches(client, tmp_path, monkeypatch):
    rows = [_row(_ts(5), 'TSLA261204C00410000', 'CALL', 410.0, '2026-12-04', 12.70, 12.90, 12.80, 46.0)]
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', _write_store(tmp_path, rows))
    r = client.get('/api/signals/latest-quote?symbol=TSLA&strike=999&expiry=2026-12-04&type=Call', headers=AUTH)
    assert r.status_code == 200
    assert r.get_json() == {'quote': None}


def test_latest_quote_null_when_store_missing(client, tmp_path, monkeypatch):
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', str(tmp_path / 'no-such-dir'))
    r = client.get('/api/signals/latest-quote?symbol=TSLA&strike=410&expiry=2026-12-04&type=Call', headers=AUTH)
    assert r.status_code == 200
    assert r.get_json() == {'quote': None}


def test_latest_quote_rejects_bad_params(client):
    for qs in [
        'symbol=TSLA&strike=410&expiry=2026-12-04',
        'symbol=TSLA&strike=abc&expiry=2026-12-04&type=Call',
        'symbol=TSLA1&strike=410&expiry=2026-12-04&type=Call',
        'symbol=TSLA&strike=410&expiry=12-04-2026&type=Call',
        'symbol=TSLA&strike=410&expiry=2026-12-04&type=Sideways',
    ]:
        r = client.get('/api/signals/latest-quote?' + qs, headers=AUTH)
        assert r.status_code == 400, qs


def test_latest_quote_falls_back_to_last_without_bid_ask(client, tmp_path, monkeypatch):
    rows = [_row(_ts(5), 'TSLA261204C00410000', 'CALL', 410.0, '2026-12-04', None, None, 12.75, None)]
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', _write_store(tmp_path, rows))
    r = client.get('/api/signals/latest-quote?symbol=TSLA&strike=410&expiry=2026-12-04&type=Call', headers=AUTH)
    assert r.status_code == 200
    q = r.get_json()['quote']
    assert q['mid'] == 12.75
    assert q['sigma'] is None
