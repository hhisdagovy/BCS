"""Sector constituent attribution.

Answers the question the Rotation Atlas cannot: when a sector shows outflow
pressure, which company inside it is doing the work.

Why this is server-side. Attribution needs a quote for every top holding plus
its fund: 66 symbols, one Finnhub call each. Finnhub's free tier allows 60
calls a minute, so a browser doing this would burn the shared key on a single
page view and 429 every other member. Here it happens once, paced under the
limit, cached for the trading day, and served to everyone as a few hundred
bytes.

Because that build takes over a minute, it never happens inside a request. The
first call after the cache goes cold returns weights immediately with
`refreshing: true` and kicks the price build off in the background; the next
call gets the priced payload.

Honesty constraints:
  - Finnhub quotes are change against the prior close, so during market hours
    this is today's move so far and after the close it is the completed
    session. The payload carries `quote_at` and the frontend labels it.
  - Weights are a dated snapshot of published fund holdings, not a live feed.
    `holdings_as_of` travels with every response.
  - No key, or no market data, still returns the holdings and weights. The
    names inside a sector are useful on their own, and a partial answer beats
    a fabricated one.
"""

import json
import os
import threading
import time
import urllib.request as _urllib_req
from datetime import date as _date
from pathlib import Path

from flask import jsonify

from app_state import state

app = state.app

# FINNHUB_API is the name this repo already uses for the key (config.js,
# deploy.yml). FINNHUB_API_KEY is accepted so a differently named Railway
# variable does not silently disable the panel.
FINNHUB_KEY = os.environ.get('FINNHUB_API', '') or os.environ.get('FINNHUB_API_KEY', '')
FINNHUB_QUOTE = 'https://finnhub.io/api/v1/quote'

# Free tier is 60 calls/minute. Pace under it rather than racing to a 429.
QUOTE_INTERVAL_SECONDS = 1.1
QUOTE_TIMEOUT_SECONDS = 8

HOLDINGS_PATH = Path(__file__).resolve().parents[1] / 'data' / 'sector_holdings.json'

_CACHE = {'key': None, 'payload': None, 'built_at': 0.0}
_CACHE_TTL_SECONDS = 60 * 30
_BUILD_LOCK = threading.Lock()
_BUILDING = False


def _load_holdings():
    with open(HOLDINGS_PATH, 'r', encoding='utf-8') as fh:
        return json.load(fh)


def _finnhub_quote(symbol):
    """Finnhub quote for one symbol, or None when it has nothing usable.

    Finnhub wants dots as hyphens in class-share tickers (BRK.B -> BRK-B).
    """
    wire_symbol = symbol.replace('.', '-')
    url = f'{FINNHUB_QUOTE}?symbol={wire_symbol}&token={FINNHUB_KEY}'
    with _urllib_req.urlopen(url, timeout=QUOTE_TIMEOUT_SECONDS) as response:
        data = json.loads(response.read().decode())
    # An unknown symbol comes back as an all-zero quote rather than an error.
    if not data or not data.get('c'):
        return None
    return data


def _every_symbol(holdings):
    symbols = []
    for etf, entry in holdings['sectors'].items():
        symbols.append(etf)
        for holding in entry['holdings']:
            symbols.append(holding['symbol'])
    # Deduplicated, order preserved, so the pacing below is predictable.
    return list(dict.fromkeys(symbols))


def _fetch_quotes(symbols):
    """Paced quote sweep. One bad symbol never aborts the rest."""
    quotes = {}
    for index, symbol in enumerate(symbols):
        if index:
            time.sleep(QUOTE_INTERVAL_SECONDS)
        try:
            quote = _finnhub_quote(symbol)
            if quote:
                quotes[symbol] = quote
        except Exception as exc:
            app.logger.warning(f'[BCS] quote failed for {symbol}: {exc}')
    return quotes


def _shape(holdings, quotes=None, refreshing=False):
    """Builds the response. `quotes` empty means weights-only, never invented."""
    quotes = quotes or {}
    quote_times = [q.get('t') for q in quotes.values() if q.get('t')]
    payload = {
        'holdings_as_of': holdings['as_of'],
        'holdings_source': holdings['source'],
        'basis': 'price change versus the prior close',
        'quote_at': max(quote_times) if quote_times else None,
        'priced': bool(quotes),
        'refreshing': refreshing,
        'sectors': {},
    }

    for etf, entry in holdings['sectors'].items():
        rows = []
        for holding in entry['holdings']:
            quote = quotes.get(holding['symbol'])
            change = quote.get('dp') if quote else None
            row = {
                'symbol': holding['symbol'],
                'name': holding['name'],
                'weight': holding['weight'],
                'change_pct': None,
                'contribution_pp': None,
            }
            if change is not None:
                row['change_pct'] = round(float(change), 2)
                # Weight is a percent of the fund, so weight/100 * change is
                # that holding's share of the fund's move, in points.
                row['contribution_pp'] = round(holding['weight'] / 100.0 * float(change), 3)
            rows.append(row)

        etf_quote = quotes.get(etf)
        etf_change = None
        if etf_quote and etf_quote.get('dp') is not None:
            etf_change = round(float(etf_quote['dp']), 2)

        payload['sectors'][etf] = {
            'sector_name': entry['sector_name'],
            'etf_change_pct': etf_change,
            'top_weight_pct': round(sum(h['weight'] for h in entry['holdings']), 2),
            'holdings': rows,
        }

    return payload


def _build_priced_cache():
    """Background price sweep. Only ever replaces the cache on success."""
    global _BUILDING
    try:
        holdings = _load_holdings()
        quotes = _fetch_quotes(_every_symbol(holdings))
        if quotes:
            _CACHE['payload'] = _shape(holdings, quotes)
            _CACHE['key'] = _date.today().isoformat()
            _CACHE['built_at'] = time.time()
    except Exception as exc:
        app.logger.warning(f'[BCS] sector constituent refresh failed: {exc}')
    finally:
        with _BUILD_LOCK:
            _BUILDING = False


def _start_refresh():
    """Kicks off one background sweep at a time. Returns True if one is running."""
    global _BUILDING
    if not FINNHUB_KEY:
        return False
    with _BUILD_LOCK:
        if _BUILDING:
            return True
        _BUILDING = True
    threading.Thread(target=_build_priced_cache, daemon=True).start()
    return True


@app.route('/api/sector/constituents')
def sector_constituents():
    """Top holdings per sector ETF with each name's contribution to the move."""
    try:
        holdings = _load_holdings()
    except FileNotFoundError:
        return jsonify({'error': 'sector holdings dataset is missing'}), 500

    fresh = (
        _CACHE['payload'] is not None
        and _CACHE['key'] == _date.today().isoformat()
        and (time.time() - _CACHE['built_at']) < _CACHE_TTL_SECONDS
    )
    if fresh:
        return jsonify(_CACHE['payload'])

    # Stale or cold. Serve what is certain now, refresh prices behind it, and
    # keep serving the last good payload rather than dropping to weights while
    # the sweep runs.
    refreshing = _start_refresh()
    if _CACHE['payload'] is not None:
        stale = dict(_CACHE['payload'])
        stale['refreshing'] = refreshing
        return jsonify(stale)
    return jsonify(_shape(holdings, None, refreshing=refreshing))
