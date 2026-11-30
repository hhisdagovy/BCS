"""Economic data proxy routes."""

import os
from datetime import datetime
import urllib.request as _urllib_req

from flask import jsonify

from app_state import state

app = state.app


FRED_KEY = os.environ.get('FRED_API_KEY', '')
FRED_BASE = 'https://api.stlouisfed.org/fred'

def _fred_get(path, params):
    """Fetch a FRED endpoint server-side and return parsed JSON."""
    import json as _json
    qs = '&'.join(f'{k}={v}' for k, v in params.items())
    url = f'{FRED_BASE}/{path}?api_key={FRED_KEY}&file_type=json&{qs}'
    with _urllib_req.urlopen(url, timeout=8) as r:
        return _json.loads(r.read().decode())

@app.route('/api/fred/rate')
def fred_rate():
    """Return the current Fed funds target range and the date it was last changed."""
    if not FRED_KEY:
        return jsonify({'error': 'FRED_API_KEY not configured'}), 503
    try:
        up = _fred_get('series/observations', {'series_id': 'DFEDTARU', 'sort_order': 'desc', 'limit': '750'})
        lo = _fred_get('series/observations', {'series_id': 'DFEDTARL', 'sort_order': 'desc', 'limit': '750'})

        up_obs = [o for o in up.get('observations', []) if o['value'] != '.']
        lo_obs = [o for o in lo.get('observations', []) if o['value'] != '.']
        if not up_obs or not lo_obs:
            return jsonify({'error': 'No data'}), 502

        upper = float(up_obs[0]['value'])
        lower = float(lo_obs[0]['value'])

        since = up_obs[-1]['date']
        for i in range(1, len(up_obs)):
            if float(up_obs[i]['value']) != upper:
                since = up_obs[i - 1]['date']
                break

        # 12-month midpoint history for the dashboard mini graph. The rate
        # only moves at FOMC meetings, so the monthly value is the last
        # observation of each month (a step series, not a smooth curve).
        by_month = {}
        for u, l in zip(up_obs, lo_obs):
            m = u['date'][:7]
            by_month[m] = (float(u['value']) + float(l['value'])) / 2
        months = sorted(by_month)[-12:]
        history = [{'label': _format_month_label(m + '-01'), 'yoy': round(by_month[m], 2)} for m in months]

        return jsonify({
            'range': f"{lower:.2f}–{upper:.2f}%",
            'since': since,
            'history': history,
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 502


@app.route('/api/fred/calendar')
def fred_calendar():
    """Return the next scheduled release dates for CPI, PPI, and the jobs report."""
    if not FRED_KEY:
        return jsonify({'error': 'FRED_API_KEY not configured'}), 503

    from datetime import date as _date
    today = _date.today().isoformat()

    releases = [
        {'key': 'cpi',  'id': 10, 'name': 'CPI & Core CPI', 'icon': 'fa-receipt'},
        {'key': 'ppi',  'id': 46, 'name': 'PPI',            'icon': 'fa-industry'},
        {'key': 'jobs', 'id': 50, 'name': 'Jobs Report',    'icon': 'fa-briefcase'},
    ]

    out = []
    try:
        for r in releases:
            data = _fred_get('release/dates', {
                'release_id': r['id'],
                'include_release_dates_with_no_data': 'true',
                'sort_order': 'asc',
                'realtime_start': today,
                'limit': '6',
            })
            dates = [d['date'] for d in data.get('release_dates', [])]
            nxt = next((d for d in dates if d >= today), None)
            if nxt:
                out.append({'name': r['name'], 'icon': r['icon'], 'date': nxt})

        out.sort(key=lambda x: x['date'])
        return jsonify({'releases': out})
    except Exception as e:
        return jsonify({'error': str(e)}), 502


# Inflation trio — proxied server-side (BLS key in browser config was invalid;
# FRED fallback keeps the dashboard live when BLS rejects the key).
BLS_KEY = os.environ.get('BLS_API_KEY', '')

INFLATION_SERIES = (
    {'id': 'CUUR0000SA0',    'fred_id': 'CPIAUCSL'},
    {'id': 'CUUR0000SA0L1E', 'fred_id': 'CPILFESL'},
    {'id': 'WPSFD4',         'fred_id': 'PPIFDS'},
)


def _yoy_history(values, labels):
    """12-month Y/Y history for the dashboard mini graphs.

    values: newest-first monthly floats; labels: matching newest-first
    month labels. Each Y/Y point needs the value 12 months prior, so
    24 monthly values yield 12 Y/Y points. Returns oldest-first
    [{label, yoy}, ...] with yoy rounded to 1 decimal, or [] when the
    history is too short.
    """
    pts = []
    for i in range(min(12, len(values) - 12)):
        base = values[i + 12]
        if base == 0:
            continue
        pts.append({'label': labels[i], 'yoy': round(((values[i] - base) / base) * 100, 1)})
    pts.reverse()
    return pts


def _yoy_from_monthly_values(values):
    """values: newest-first floats; needs >= 13 for Y/Y, >= 14 for delta."""
    if len(values) < 13:
        return None
    curr = values[0]
    yr0 = values[12]
    if yr0 == 0:
        return None
    yoy = ((curr - yr0) / yr0) * 100
    delta = None
    if len(values) >= 14:
        prev = values[1]
        yr1 = values[13]
        if yr1 != 0:
            prev_yoy = ((prev - yr1) / yr1) * 100
            delta = yoy - prev_yoy
    return {
        'yoy': f'{yoy:.1f}',
        'delta': f'{delta:.2f}' if delta is not None else None,
    }


def _format_month_label(iso_date):
    try:
        dt = datetime.strptime(iso_date[:10], '%Y-%m-%d')
        return dt.strftime('%b %Y')
    except ValueError:
        return iso_date


def _inflation_from_fred(series_id):
    data = _fred_get('series/observations', {
        'series_id': series_id,
        'sort_order': 'desc',
        'limit': '25',
    })
    obs = [o for o in data.get('observations', []) if o.get('value') not in ('.', '', None)]
    if len(obs) < 13:
        return None
    values = [float(o['value']) for o in obs]
    stats = _yoy_from_monthly_values(values)
    if not stats:
        return None
    stats['date'] = _format_month_label(obs[0]['date'])
    labels = [_format_month_label(o['date']) for o in obs]
    stats['history'] = _yoy_history(values, labels)
    return stats


def _inflation_from_bls(series_id):
    if not BLS_KEY:
        return None
    import json as _json
    now = datetime.now()
    payload = _json.dumps({
        'seriesid': [series_id],
        'startyear': str(now.year - 2),
        'endyear': str(now.year),
        'registrationkey': BLS_KEY,
    }).encode()
    req = _urllib_req.Request(
        'https://api.bls.gov/publicAPI/v2/timeseries/data/',
        data=payload,
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    with _urllib_req.urlopen(req, timeout=10) as r:
        body = _json.loads(r.read().decode())
    if body.get('status') != 'REQUEST_SUCCEEDED':
        return None
    pts = body['Results']['series'][0]['data']
    if len(pts) < 13:
        return None
    values = [float(p['value']) for p in pts]
    stats = _yoy_from_monthly_values(values)
    if not stats:
        return None
    stats['date'] = f"{pts[0]['periodName']} {pts[0]['year']}"
    labels = [f"{p['periodName']} {p['year']}" for p in pts]
    stats['history'] = _yoy_history(values, labels)
    return stats


@app.route('/api/econ/inflation')
def econ_inflation():
    """Return CPI, Core CPI, and PPI Y/Y readings for the dashboard econ cards."""
    if not FRED_KEY:
        return jsonify({'error': 'Macro data not configured'}), 503

    out = {}
    source = 'fred'
    for spec in INFLATION_SERIES:
        row = _inflation_from_bls(spec['id'])
        if row:
            source = 'bls'
        else:
            row = _inflation_from_fred(spec['fred_id'])
        if row:
            out[spec['id']] = row

    if not out:
        return jsonify({'error': 'Inflation data unavailable'}), 502
    return jsonify({'series': out, 'source': source})
