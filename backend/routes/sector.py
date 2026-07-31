"""Sector constituent attribution.

Answers the question the Rotation Atlas cannot: when a sector shows outflow
pressure, which company inside it is doing the work.

Why this is server-side. Attribution needs a daily bar for every top holding
(55 symbols). Polygon's per-ticker endpoints are rate limited to a handful of
calls a minute on our tier, and the grouped-daily endpoint that returns every
US ticker at once is a multi-megabyte response — too heavy to push at every
member's browser. One call here, cached for the session, serves everyone with
a few hundred bytes.

Honesty constraints:
  - The Polygon keys are end-of-day tier, so this describes the latest
    COMPLETED session, never live intraday flow. The payload says which
    session it measured and the frontend must label it.
  - Weights are a dated snapshot of published fund holdings, not a live feed.
    `holdings_as_of` travels with every response.
  - No key, or no market data, still returns the holdings and weights. The
    names inside a sector are useful on their own, and a partial answer beats
    a fabricated one.
"""

import json
import os
import time
import urllib.request as _urllib_req
from datetime import date as _date, datetime, timedelta
from pathlib import Path

from flask import jsonify

from app_state import state

app = state.app

POLYGON_KEY = os.environ.get('POLYGON_API_KEY', '')
POLYGON_GROUPED = 'https://api.polygon.io/v2/aggs/grouped/locale/us/market/stocks'

HOLDINGS_PATH = Path(__file__).resolve().parents[1] / 'data' / 'sector_holdings.json'

# Grouped-daily bars are immutable once a session closes, so this only ever
# refetches when the trading day rolls over or the process restarts.
_CACHE = {'key': None, 'payload': None, 'built_at': 0.0}
_CACHE_TTL_SECONDS = 60 * 60 * 12


def _load_holdings():
    with open(HOLDINGS_PATH, 'r', encoding='utf-8') as fh:
        return json.load(fh)


def _grouped_daily(day):
    """Every US ticker's OHLC for one date, or None when that date has no session."""
    url = f'{POLYGON_GROUPED}/{day}?adjusted=true&apiKey={POLYGON_KEY}'
    with _urllib_req.urlopen(url, timeout=20) as response:
        data = json.loads(response.read().decode())
    if data.get('status') not in ('OK', 'DELAYED'):
        return None
    results = data.get('results') or []
    return results or None


def _closes_for(symbols, day):
    """Close price per requested symbol for `day`, or None if the market was shut."""
    rows = _grouped_daily(day)
    if not rows:
        return None
    wanted = set(symbols)
    closes = {}
    for row in rows:
        ticker = row.get('T')
        if ticker in wanted and row.get('c') is not None:
            closes[ticker] = float(row['c'])
    return closes or None


def _walk_back_for_session(symbols, start, max_back=6):
    """Newest completed session on or before `start` that actually has bars."""
    cursor = start
    for _ in range(max_back):
        closes = _closes_for(symbols, cursor.isoformat())
        if closes:
            return cursor.isoformat(), closes
        cursor -= timedelta(days=1)
    return None, None


def _every_symbol(holdings):
    symbols = set()
    for etf, entry in holdings['sectors'].items():
        symbols.add(etf)
        for holding in entry['holdings']:
            symbols.add(holding['symbol'])
    return symbols


def _build_payload():
    holdings = _load_holdings()
    base = {
        'holdings_as_of': holdings['as_of'],
        'holdings_source': holdings['source'],
        'basis': 'latest completed session, close over prior close',
        'session': None,
        'prior_session': None,
        'priced': False,
        'sectors': {},
    }

    symbols = _every_symbol(holdings)
    closes = prior_closes = None
    session = prior_session = None

    if POLYGON_KEY:
        # Yesterday, not today: an in-progress session has no grouped bar, and
        # the EOD tier does not publish today's until after the close anyway.
        session, closes = _walk_back_for_session(symbols, _date.today() - timedelta(days=1))
        if session:
            prior = datetime.strptime(session, '%Y-%m-%d').date() - timedelta(days=1)
            prior_session, prior_closes = _walk_back_for_session(symbols, prior)

    priced = bool(closes and prior_closes)
    base['session'] = session
    base['prior_session'] = prior_session
    base['priced'] = priced

    for etf, entry in holdings['sectors'].items():
        rows = []
        for holding in entry['holdings']:
            symbol = holding['symbol']
            row = {
                'symbol': symbol,
                'name': holding['name'],
                'weight': holding['weight'],
                'change_pct': None,
                'contribution_pp': None,
            }
            if priced:
                now = closes.get(symbol)
                before = prior_closes.get(symbol)
                if now is not None and before:
                    change = (now - before) / before * 100.0
                    row['change_pct'] = round(change, 2)
                    # Weight is a percent of the fund, so weight/100 * change
                    # is that holding's share of the fund's move, in points.
                    row['contribution_pp'] = round(holding['weight'] / 100.0 * change, 3)
            rows.append(row)

        etf_change = None
        if priced:
            now = closes.get(etf)
            before = prior_closes.get(etf)
            if now is not None and before:
                etf_change = round((now - before) / before * 100.0, 2)

        base['sectors'][etf] = {
            'sector_name': entry['sector_name'],
            'etf_change_pct': etf_change,
            'top_weight_pct': round(sum(h['weight'] for h in entry['holdings']), 2),
            'holdings': rows,
        }

    return base


@app.route('/api/sector/constituents')
def sector_constituents():
    """Top holdings per sector ETF with each name's contribution to the sector move."""
    try:
        cache_key = _date.today().isoformat()
        fresh = (
            _CACHE['payload'] is not None
            and _CACHE['key'] == cache_key
            and (time.time() - _CACHE['built_at']) < _CACHE_TTL_SECONDS
        )
        if not fresh:
            _CACHE['payload'] = _build_payload()
            _CACHE['key'] = cache_key
            _CACHE['built_at'] = time.time()
        return jsonify(_CACHE['payload'])
    except FileNotFoundError:
        return jsonify({'error': 'sector holdings dataset is missing'}), 500
    except Exception as exc:  # upstream failure must not take the panel down
        app.logger.warning(f'[BCS] sector constituents failed: {exc}')
        try:
            holdings = _load_holdings()
        except Exception:
            return jsonify({'error': str(exc)}), 502
        return jsonify({
            'holdings_as_of': holdings['as_of'],
            'holdings_source': holdings['source'],
            'basis': 'latest completed session, close over prior close',
            'session': None,
            'prior_session': None,
            'priced': False,
            'sectors': {
                etf: {
                    'sector_name': entry['sector_name'],
                    'etf_change_pct': None,
                    'top_weight_pct': round(sum(h['weight'] for h in entry['holdings']), 2),
                    'holdings': [
                        {
                            'symbol': h['symbol'], 'name': h['name'], 'weight': h['weight'],
                            'change_pct': None, 'contribution_pp': None,
                        }
                        for h in entry['holdings']
                    ],
                }
                for etf, entry in holdings['sectors'].items()
            },
        })
