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
