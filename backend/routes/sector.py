"""Sector constituent attribution.

Answers the question the Rotation Atlas cannot: when a sector shows outflow
pressure, which company inside it is doing the work.

Design note. The panel only ever shows ONE sector, so this fetches one sector's
quotes on demand: five holdings plus the fund, six Finnhub calls, answered
inline in about a second. An earlier version swept all 66 symbols up front,
which took over a minute, could not run inside a request, and needed a
background thread plus a client retry to paper over the wait. Per-sector is
strictly simpler and it is instant for the sector the member is actually
looking at.

Quotes are cached per symbol and shared across sectors and members, so clicking
through the map costs nothing after the first visit to each sector.

Honesty constraints:
  - Finnhub quotes are change against the prior close, so during market hours
    this is today's move so far and after the close it is the completed
    session. The payload carries `quote_at` and the frontend labels it.
  - Weights are a dated snapshot of published fund holdings, not a live feed.
    `holdings_as_of` travels with every response.
  - No key, or no market data, still returns the holdings and weights, with a
    `reason` saying why prices are missing. A partial answer beats a fabricated
    one, and a diagnosable one beats a silent one.
"""

import json
import os
import threading
import time
import urllib.error
import urllib.request as _urllib_req
from pathlib import Path

from flask import jsonify, request

from app_state import state

app = state.app

# FINNHUB_API is the name this repo already uses for the key (config.js,
# deploy.yml, Railway). FINNHUB_API_KEY is accepted as a fallback so a
# differently named variable does not silently disable the panel.
FINNHUB_QUOTE = 'https://finnhub.io/api/v1/quote'
QUOTE_TIMEOUT_SECONDS = 6
QUOTE_TTL_SECONDS = 10 * 60

HOLDINGS_PATH = Path(__file__).resolve().parents[1] / 'data' / 'sector_holdings.json'

_QUOTES = {}
_QUOTES_LOCK = threading.Lock()
_HOLDINGS_CACHE = None


def _finnhub_key():
    """Read at call time, not import time, so a key added later still works."""
    return os.environ.get('FINNHUB_API', '').strip() or os.environ.get('FINNHUB_API_KEY', '').strip()


def _load_holdings():
    global _HOLDINGS_CACHE
    if _HOLDINGS_CACHE is None:
        with open(HOLDINGS_PATH, 'r', encoding='utf-8') as fh:
            _HOLDINGS_CACHE = json.load(fh)
    return _HOLDINGS_CACHE


def _cached_quote(symbol):
    with _QUOTES_LOCK:
        entry = _QUOTES.get(symbol)
    if not entry:
        return None
    fetched_at, quote = entry
    if time.time() - fetched_at > QUOTE_TTL_SECONDS:
        return None
    return quote


def _fetch_quote(symbol, key):
    """One Finnhub quote. Returns (quote|None, error|None).

    Finnhub wants dotted tickers hyphenated (BRK.B -> BRK-B), and answers for
    an unknown symbol with an all-zero body and a 200 rather than an error.
    """
    url = f'{FINNHUB_QUOTE}?symbol={symbol.replace(".", "-")}&token={key}'
    try:
        with _urllib_req.urlopen(url, timeout=QUOTE_TIMEOUT_SECONDS) as response:
            data = json.loads(response.read().decode())
    except urllib.error.HTTPError as exc:
        return None, ('rate_limited' if exc.code == 429 else f'http_{exc.code}')
    except Exception as exc:
        app.logger.warning(f'[BCS] quote failed for {symbol}: {exc}')
        return None, 'upstream_error'
    if not data or not data.get('c'):
        return None, None  # unknown symbol: no data, but not a failure
    with _QUOTES_LOCK:
        _QUOTES[symbol] = (time.time(), data)
    return data, None


def _quotes_for(symbols, key):
    """Cache-first quote lookup. Stops early if the upstream rate limits us."""
    quotes = {}
    error = None
    for symbol in symbols:
        cached = _cached_quote(symbol)
        if cached:
            quotes[symbol] = cached
            continue
        if error == 'rate_limited':
            continue
        quote, failure = _fetch_quote(symbol, key)
        if quote:
            quotes[symbol] = quote
        elif failure:
            error = failure
    return quotes, error


def _sector_payload(etf, entry, quotes):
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
            # Weight is a percent of the fund, so weight/100 * change is that
            # holding's share of the fund's move, in points.
            row['contribution_pp'] = round(holding['weight'] / 100.0 * float(change), 3)
        rows.append(row)

    fund = quotes.get(etf)
    return {
        'sector_name': entry['sector_name'],
        'etf_change_pct': round(float(fund['dp']), 2) if fund and fund.get('dp') is not None else None,
        'top_weight_pct': round(sum(h['weight'] for h in entry['holdings']), 2),
        'holdings': rows,
    }


@app.route('/api/sector/constituents')
def sector_constituents():
    """Top holdings for a sector, with each name's contribution to its move.

    `?etf=XLK` prices that one sector inline. Without it, every sector comes
    back with whatever quotes are already cached, so the response stays fast.
    """
    try:
        holdings = _load_holdings()
    except FileNotFoundError:
        return jsonify({'error': 'sector holdings dataset is missing'}), 500

    key = _finnhub_key()
    wanted = (request.args.get('etf') or '').strip().upper()
    if wanted and wanted not in holdings['sectors']:
        return jsonify({'error': f'unknown sector etf: {wanted}'}), 404

    targets = {wanted: holdings['sectors'][wanted]} if wanted else holdings['sectors']

    error = None
    if wanted and key:
        symbols = [wanted] + [h['symbol'] for h in targets[wanted]['holdings']]
        quotes, error = _quotes_for(symbols, key)
    else:
        # No sector asked for, or no key: serve only what is already cached.
        quotes = {}
        for etf, entry in targets.items():
            for symbol in [etf] + [h['symbol'] for h in entry['holdings']]:
                cached = _cached_quote(symbol)
                if cached:
                    quotes[symbol] = cached

    sectors = {etf: _sector_payload(etf, entry, quotes) for etf, entry in targets.items()}
    priced = any(
        row['contribution_pp'] is not None
        for sector in sectors.values() for row in sector['holdings']
    )

    # Why prices are missing, so this is diagnosable from the browser instead
    # of by guesswork. Never reports the key itself, only whether one is set.
    if priced:
        reason = 'ok'
    elif not key:
        reason = 'no_api_key'
    elif error:
        reason = error
    elif not wanted:
        reason = 'no_sector_requested'
    else:
        reason = 'no_quotes_returned'

    quote_times = [q.get('t') for q in quotes.values() if q.get('t')]
    return jsonify({
        'holdings_as_of': holdings['as_of'],
        'holdings_source': holdings['source'],
        'basis': 'price change versus the prior close',
        'quote_at': max(quote_times) if quote_times else None,
        'priced': priced,
        'reason': reason,
        'key_present': bool(key),
        'etf': wanted or None,
        'sectors': sectors,
    })
