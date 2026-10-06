"""Weather endpoint reads fresh aggregates and handles setup failures honestly."""


def test_weather_endpoint_no_store_and_closed_r(client, monkeypatch, tmp_path):
    monkeypatch.setenv('BCS_ENGINE_LOG_DIR', str(tmp_path))
    monkeypatch.setenv('BCS_WEATHER_ENGINES', 'SPY')
    from datetime import datetime, time, timezone
    from engine_weather import ET, trading_sessions
    latest = trading_sessions(datetime.now(timezone.utc).astimezone(ET).date())[-1]
    closed_at = datetime.combine(latest, time.min, tzinfo=ET).isoformat()
    folder = tmp_path / 'spy'
    folder.mkdir()
    (folder / 'spy_trade_log.csv').write_text(
        'trade_id,ticker,direction,exit_time_utc,exit_r_multiple\n'
        f'trade-1,SPY,PUT,{closed_at},1.5\n'
    )
    response = client.get('/api/signals/engine-weather')
    assert response.status_code == 200
    assert response.headers['Cache-Control'] == 'no-store'
    assert response.json['engines'][0]['total_r'] == 1.5
    assert response.json['engines'][0]['rank'] == 1


def test_weather_endpoint_missing_logs_is_unavailable(client, monkeypatch, tmp_path):
    monkeypatch.setenv('BCS_ENGINE_LOG_DIR', str(tmp_path))
    monkeypatch.setenv('BCS_WEATHER_ENGINES', 'SPY')
    response = client.get('/api/signals/engine-weather')
    assert response.status_code == 200
    assert response.json['engines'][0]['status'] == 'unavailable'
    assert response.json['engines'][0]['rank'] is None


def test_weather_endpoint_invalid_roster_fails_closed(client, monkeypatch):
    monkeypatch.setenv('BCS_WEATHER_ENGINES', '../TEST')
    response = client.get('/api/signals/engine-weather')
    assert response.status_code == 503
    assert response.json == {'error': 'Engine results unavailable'}
