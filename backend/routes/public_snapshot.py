"""Short-lived, anonymous first views. Cold or expired reads use the normal browser path."""
import gzip
import json
import os
import subprocess
import threading
import time
from pathlib import Path

from flask import Response, request

from app_state import state
from routes.replay import replay_bars

app = state.app
_cache = {}
_lock = threading.Lock()
_next_refresh = 0
_previous = None


def _store(name, as_of, data):
    raw = json.dumps(dict(data, asOf=as_of), allow_nan=False, separators=(',', ':')).encode()
    _cache[name] = (as_of / 1000, raw, gzip.compress(raw, compresslevel=5))


def _build():
    global _previous
    try:
        env = {key: os.environ[key] for key in ('PATH', 'VITE_SUPABASE_PUBLISHABLE_KEY')}
        env['VITE_SUPABASE_URL'] = os.getenv('VITE_SUPABASE_URL') or os.environ['SUPABASE_URL']
        if _previous:
            env['PREVIOUS_DIGEST'] = _previous['digest']
        worker = Path(__file__).resolve().parents[1] / 'public-snapshot.mjs'
        result = subprocess.run(['node', str(worker)], env=env, timeout=18,
                                capture_output=True, check=True)
        payload = json.loads(result.stdout)
        if payload.get('unchanged'):
            payload = dict(_previous, asOf=payload['asOf'])
        else:
            _previous = payload
        for key in ('stats', 'ledger', 'history'):
            if key in payload:
                _store(key, payload['asOf'], payload[key])
        chart = payload.get('chart')
        if not chart:
            _cache.pop('chart', None)
        else:
            sessions = []
            for date in chart['dates']:
                with app.test_request_context('/api/replay/bars', query_string={
                        'symbol': chart['row']['stock'], 'date': date}):
                    response = app.make_response(replay_bars())
                    if response.status_code != 200:
                        return
                    sessions.append(response.get_json())
            _store('chart', payload['asOf'], dict(row=chart['row'], sessions=sessions))
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        app.logger.warning('Public snapshot refresh unavailable')
    finally:
        _lock.release()


def _schedule():
    global _next_refresh
    now = time.time()
    if (now >= _next_refresh and os.getenv('VITE_SUPABASE_PUBLISHABLE_KEY', '').startswith('sb_publishable_')
            and _lock.acquire(False)):
        _next_refresh = now + 24
        try:
            threading.Thread(target=_build, daemon=True).start()
        except RuntimeError:
            _lock.release()
            app.logger.warning('Cannot schedule public snapshot refresh')


def start_warmer():
    """Only the single-worker public service opts into background revalidation."""
    def warm():
        while True:
            _schedule()
            time.sleep(max(1, _next_refresh - time.time()))

    threading.Thread(target=warm, daemon=True, name='snapshot-warmer').start()


@app.get('/api/public/v1/<view>')
def public_snapshot(view):
    if view not in ('ledger', 'stats', 'chart', 'history'):
        return '', 404
    _schedule()
    now = time.time()
    item = _cache.get(view)
    if not item or not 0 <= now - item[0] < 30:
        return '', 204, {'Cache-Control': 'no-store'}
    compressed = request.accept_encodings['gzip'] > 0
    res = Response(item[2 if compressed else 1], mimetype='application/json')
    if compressed:
        res.headers['Content-Encoding'] = 'gzip'
    res.headers['Vary'] = 'Accept-Encoding'
    res.headers['Cache-Control'] = 'public, max-age=' + str(int(30 - (now - item[0])))
    return res
