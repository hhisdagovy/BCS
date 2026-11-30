"""Econ mini-graph history: the inflation and Fed-rate endpoints return a
12-month history alongside the latest reading, so the dashboard can plot
one dot per print with a target line (Hamza 2026-11-30, mockup #4)."""


def test_yoy_history_twelve_points_oldest_first():
    from routes.econ import _yoy_history

    # 25 monthly values, newest first, rising 1 a month from a base of 100.
    values = [100 + i for i in range(25)][::-1]
    labels = ['M%02d' % i for i in range(25)][::-1]
    hist = _yoy_history(values, labels)
    assert len(hist) == 12
    # Oldest Y/Y: (113-101)/101 = 11.9%. Newest: (124-112)/112 = 10.7%.
    assert hist[0] == {'label': 'M13', 'yoy': 11.9}
    assert hist[-1] == {'label': 'M24', 'yoy': 10.7}


def test_yoy_history_short_returns_fewer_points_not_error():
    from routes.econ import _yoy_history

    assert len(_yoy_history([100.0] * 14, ['M'] * 14)) == 2
    assert _yoy_history([100.0] * 12, ['M'] * 12) == []


def test_inflation_endpoint_returns_history(monkeypatch):
    import routes.econ as econ

    # Stub the FRED fetch: 25 monthly observations, newest first, so the
    # Y/Y history is computable. No network, no BLS key.
    def fake_fred(path, params):
        assert params.get('series_id') in ('CPIAUCSL', 'CPILFESL', 'PPIFDS')
        assert params.get('limit') == '25'
        return {'observations': [
            {'date': '2026-%02d-01' % m, 'value': str(100 + m)}
            for m in range(10, 0, -1)
        ] + [
            {'date': '2025-%02d-01' % m, 'value': str(90 + m)}
            for m in range(12, 0, -1)
        ] + [
            {'date': '2024-12-01', 'value': '99'},
            {'date': '2024-11-01', 'value': '98'},
            {'date': '2024-10-01', 'value': '97'},
        ]}

    monkeypatch.setattr(econ, '_fred_get', fake_fred)
    monkeypatch.setattr(econ, 'BLS_KEY', '')
    monkeypatch.setattr(econ, 'FRED_KEY', 'test')

    from app_state import state
    client = state.app.test_client()
    res = client.get('/api/econ/inflation')
    assert res.status_code == 200
    body = res.get_json()
    assert set(body['series']) == {'CUUR0000SA0', 'CUUR0000SA0L1E', 'WPSFD4'}
    for row in body['series'].values():
        assert 'yoy' in row and 'delta' in row and 'date' in row
        hist = row['history']
        assert len(hist) == 12
        assert all(set(p) == {'label', 'yoy'} for p in hist)
        # History ends on the latest reading.
        assert hist[-1]['yoy'] == float(row['yoy'])
