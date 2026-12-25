import gzip
import time

from routes import public_snapshot as views


def test_public_snapshot_freshness_and_compression(client, monkeypatch):
    monkeypatch.delenv('VITE_SUPABASE_PUBLISHABLE_KEY', raising=False)
    monkeypatch.setattr(views, '_cache', {})
    path = '/api/public/v1/stats'
    assert client.get('/api/public/v1/other').status_code == 404
    assert client.get(path).status_code == 204
    now = int(time.time() * 1000)
    views._store('stats', now, {'count': 12})
    plain = client.get(path)
    assert plain.get_json() == {'asOf': now, 'count': 12}
    compressed = client.get(path, headers={'Accept-Encoding': 'gzip'})
    assert gzip.decompress(compressed.data) == plain.data
    assert compressed.headers['Vary'].startswith('Accept-Encoding')
    assert 0 < compressed.cache_control.max_age <= 30
    views._store('stats', now - 31000, {'count': 11})
    expired = client.get(path)
    assert expired.status_code == 204 and expired.cache_control.no_store


def test_unchanged_and_failed_revalidation(monkeypatch):
    import json
    import subprocess
    from types import SimpleNamespace

    monkeypatch.setattr(views, '_cache', {})
    monkeypatch.setattr(views, '_previous', None)
    monkeypatch.setenv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
    monkeypatch.setenv('VITE_SUPABASE_URL', 'https://example.invalid')
    calls = []

    def worker(*args, env, **kwargs):
        calls.append(env.get('PREVIOUS_DIGEST'))
        if len(calls) == 1:
            data = dict(asOf=1000, digest='abc', stats={'count': 7}, ledger={'rows': []}, history={'rows': [{'id': 'a'}], 'count': 1})
        elif len(calls) == 2:
            data = dict(asOf=25000, unchanged=True)
        else:
            raise subprocess.TimeoutExpired('node', 18)
        return SimpleNamespace(stdout=json.dumps(data))

    monkeypatch.setattr(views.subprocess, 'run', worker)
    for expected in (1, 25, 25):
        assert views._lock.acquire(False)
        views._build()
        assert views._cache['stats'][0] == expected
        assert json.loads(views._cache['stats'][1])['count'] == 7
    assert calls == [None, 'abc', 'abc']
    assert json.loads(views._cache['history'][1])['count'] == 1


def test_history_view_serves_complete_ledger(client, monkeypatch):
    monkeypatch.delenv('VITE_SUPABASE_PUBLISHABLE_KEY', raising=False)
    monkeypatch.setattr(views, '_cache', {})
    now = int(time.time() * 1000)
    rows = [{'id': 'a', 'stock': 'SPY', 'status': 'Closed'}]
    views._store('history', now, {'rows': rows, 'count': 1, 'stats': {'total_alerts': 1073}})
    response = client.get('/api/public/v1/history')
    assert response.status_code == 200
    assert response.get_json() == {'asOf': now, 'rows': rows, 'count': 1, 'stats': {'total_alerts': 1073}}
