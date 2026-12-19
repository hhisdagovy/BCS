"""The signal paywall, tested the way an attacker would probe it.

Row-level security does the real work and its proof lives in
supabase/tests/bcs_signals_entitlement_rls_test.sql, run against a real
Postgres. This file holds the Flask half: the open latest-signals route
stays gone, the quote route answers only for engines the caller's plan
covers, and the SQL rosters cannot drift from tickers.ts.
"""

import json
import re
from pathlib import Path

import routes.signals as signals_mod

ROOT = Path(__file__).resolve().parents[2]
QUOTE = '/api/signals/latest-quote?symbol={}&strike=410&expiry=2026-12-04&type=Call'
SIGNUM = ['SPY', 'TSLA', 'META', 'AAPL', 'MSFT', 'AMZN']


def _store(tmp_path, symbol='TSLA'):
    store = tmp_path / 'quote_store'
    store.mkdir(exist_ok=True)
    row = {
        'ts_et': '2026-12-19 10:00:00', 'symbol': symbol,
        'contract': symbol + '261204C00410000', 'direction': 'CALL',
        'strike': 410.0, 'expiry': '2026-12-04', 'bid': 12.7, 'ask': 12.9,
        'last': 12.8, 'implied_volatility': 46.0,
    }
    (store / (symbol + '_quotes.jsonl')).write_text(json.dumps(row) + '\n')
    return str(store)


def test_latest_signals_route_is_gone(client, fake_supabase):
    # Even with rows in the store and a token in hand, there is no route
    # to answer. Members read the table under RLS instead.
    fake_supabase.table('bcs_signals').upsert(
        {'stock': 'AMD', 'status': 'Open', 'strike': 150}).execute()
    for headers in ({}, {'Authorization': 'Bearer anything'}):
        r = client.get('/api/signals/latest?limit=50', headers=headers)
        # 405, not 404: DELETE /api/signals/<id> still owns the path shape.
        assert r.status_code == 405
        assert b'AMD' not in r.data


def test_quote_requires_a_token(client, tmp_path, monkeypatch):
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', _store(tmp_path))
    r = client.get(QUOTE.format('TSLA'))
    assert r.status_code == 401
    assert 'quote' not in r.get_json()


def test_quote_serves_an_entitled_engine(client, tmp_path, monkeypatch):
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', _store(tmp_path))
    monkeypatch.setattr(signals_mod, '_member_signal_tickers', lambda t: SIGNUM)
    r = client.get(QUOTE.format('TSLA'), headers={'Authorization': 'Bearer member'})
    assert r.status_code == 200
    assert r.get_json()['quote']['mid'] == 12.80


def test_quote_refuses_an_engine_outside_the_plan(client, tmp_path, monkeypatch):
    # A Signum member asking directly for AMD, and a Vigil member asking
    # for anything but their pick, get the same plain no. The store even
    # holds the AMD row; entitlement decides before the file is read.
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', _store(tmp_path, 'AMD'))
    monkeypatch.setattr(signals_mod, '_member_signal_tickers', lambda t: SIGNUM)
    r = client.get(QUOTE.format('AMD'), headers={'Authorization': 'Bearer signum'})
    assert r.status_code == 403
    monkeypatch.setattr(signals_mod, '_member_signal_tickers', lambda t: ['SPY'])
    r = client.get(QUOTE.format('AMD'), headers={'Authorization': 'Bearer vigil'})
    assert r.status_code == 403


def test_quote_refuses_revoked_and_unknown_tokens(client, tmp_path, monkeypatch):
    # Revoked, demo, and forged tokens all arrive here as an empty list
    # from the database function.
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', _store(tmp_path))
    monkeypatch.setattr(signals_mod, '_member_signal_tickers', lambda t: [])
    r = client.get(QUOTE.format('TSLA'), headers={'Authorization': 'Bearer revoked'})
    assert r.status_code == 403


def test_quote_fails_closed_when_the_access_check_is_down(client, tmp_path, monkeypatch):
    monkeypatch.setattr(signals_mod, 'QUOTE_STORE_DIR', _store(tmp_path))
    monkeypatch.setattr(signals_mod, '_member_signal_tickers', lambda t: None)
    r = client.get(QUOTE.format('TSLA'), headers={'Authorization': 'Bearer member'})
    assert r.status_code == 503
    assert 'quote' not in r.get_json()


def test_member_tickers_rpc_contract(monkeypatch):
    """The helper calls the SQL function as the member, and reads a
    rejected token as no engines rather than an outage."""
    import urllib.error
    import urllib.request

    from routes import auth as auth_mod

    monkeypatch.setenv('SUPABASE_URL', 'https://example.supabase.co')
    monkeypatch.setenv('SUPABASE_SERVICE_ROLE_KEY', 'service-key-for-test')
    monkeypatch.delenv('VITE_SUPABASE_PUBLISHABLE_KEY', raising=False)
    seen = {}

    class Resp:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return b'["SPY", "TSLA"]'

    def fake_open(req, timeout=None):
        seen['url'] = req.full_url
        seen['auth'] = req.headers.get('Authorization')
        return Resp()

    monkeypatch.setattr(urllib.request, 'urlopen', fake_open)
    assert auth_mod._member_signal_tickers('member-jwt') == ['SPY', 'TSLA']
    assert seen['url'].endswith('/rest/v1/rpc/bcs_my_signal_tickers')
    assert seen['auth'] == 'Bearer member-jwt'

    def reject(req, timeout=None):
        raise urllib.error.HTTPError(req.full_url, 401, 'no', {}, None)

    monkeypatch.setattr(urllib.request, 'urlopen', reject)
    assert auth_mod._member_signal_tickers('forged') == []

    def down(req, timeout=None):
        raise urllib.error.URLError('connection refused')

    monkeypatch.setattr(urllib.request, 'urlopen', down)
    assert auth_mod._member_signal_tickers('member-jwt') is None


def _ts_roster(name):
    text = (ROOT / 'supabase/functions/_shared/tickers.ts').read_text()
    block = re.search(rf'export const {name} = \[(.*?)\]', text, re.S)
    assert block, name
    return re.findall(r'"([A-Z]+)"', block.group(1))


def test_sql_rosters_match_tickers_ts():
    sql = (ROOT / 'supabase/migrations/20261219000000_bcs_signals_entitlement_rls.sql').read_text()
    arrays = {
        m.group(2): re.findall(r"'([A-Z]+)'", m.group(1))
        for m in re.finditer(r"array\[([^\]]*)\]::text\[\] as (\w+)", sql)
    }
    live = _ts_roster('LIVE_TICKERS')
    assert arrays['live'] == live
    assert arrays['signum'] == _ts_roster('SIGNUM_TICKERS')
    # CHANNEL_TICKERS spreads LIVE and adds NVDA in TypeScript.
    assert arrays['channel'] == live + _ts_roster('CHANNEL_TICKERS')


def test_dashboard_no_longer_calls_the_retired_route():
    js = (ROOT / 'assets/js/backend-signals.js').read_text()
    assert '/api/signals/latest?' not in js
    assert 'Authorization' in js  # the quote read carries the session
