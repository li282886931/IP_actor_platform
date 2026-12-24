from datetime import datetime, timedelta

from app.models import DataAsset, DataSource, Project
from app.services import project_weather
from test_ai_user_isolation import login
from test_live_analysis import live


def test_project_weather_uses_registered_connector_and_matches_only_a_forecast_date(live, monkeypatch):
    client, sessions, headers, (pid, _, _) = live
    path = f'/projects/{pid}/weather-forecast'
    today = datetime.now(project_weather.CHINA_TIME).date()
    dates = [(today + timedelta(days=i)).isoformat() for i in range(3)]
    calls, cache = [], {}

    class Response:
        def __init__(self, payload):
            self.payload = payload

        def raise_for_status(self):
            pass

        def json(self):
            return self.payload

    def fetch(url, **kwargs):
        calls.append((url, kwargs))
        if url.endswith('/lookup'):
            return Response({'code': '200', 'location': [
                {'id': '101210101', 'name': '杭州', 'adm1': '浙江省'},
                {'id': '101210102', 'name': '萧山', 'adm1': '浙江省'},
            ]})
        return Response({'code': '200', 'fxLink': 'https://www.qweather.com/weather/hangzhou.html',
                         'updateTime': dates[0] + 'T09:00+08:00',
                         'daily': [{'fxDate': day, 'tempMin': '10', 'tempMax': '17',
                                    'textDay': '多云', 'humidity': '60'} for day in dates]})

    monkeypatch.setenv('QWEATHER_API_HOST', 'testaccount.yun.qweatherapi.com')
    monkeypatch.setenv('DATA_CONNECTOR_SECRET_QW_TEST', 'test-key')
    monkeypatch.setattr(project_weather.requests, 'get', fetch)
    monkeypatch.setattr(project_weather, 'redis_get_json', cache.get)
    monkeypatch.setattr(project_weather, 'redis_set_json', lambda k, v, ttl_seconds: cache.__setitem__(k, v))
    outsider, _ = login(client, monkeypatch, 'brand_user')
    with sessions() as db:
        project = db.get(Project, pid)
        project.schedule = ''
        db.add(DataSource(name='和风天气', tenant_id=project.tenant_id, source_kind='api',
                          connector_key='qweather', status='active', credential_ref='qw_test',
                          scope_config={'roles': ['Organizer'], 'project_ids': [pid]}))
        db.commit()
    assert client.get(path).status_code == 401
    assert client.get(path, headers=outsider).status_code == 403
    assert not calls
    response = client.get(path, headers=headers)
    assert response.status_code == 200, response.text
    forecast = response.json()['data']
    assert forecast['location'] == '浙江省 · 杭州'
    assert forecast['daily'][0]['temp_max'] == 17
    assert forecast['schedule_date'] is None and forecast['event_day_available'] is False
    assert 'test-key' not in response.text and 'testaccount' not in response.text
    assert calls[0][1]['params']['location'] == '杭州'
    assert calls[1][1]['params'] == {'location': '101210101'}
    with sessions() as db:
        project = db.get(Project, pid)
        project.schedule = dates[1]
        db.commit()
    assert client.get(path, headers=headers).json()['data']['event_day_available'] is True
    with sessions() as db:
        project = db.get(Project, pid)
        project.schedule = (today + timedelta(days=8)).isoformat()
        db.commit()
        assert db.query(DataAsset).filter_by(project_id=pid).count() == 0
    assert client.get(path, headers=headers).json()['data']['event_day_available'] is False
    assert len(calls) == 2


def test_project_weather_never_reads_a_connector_scoped_to_another_project(live, monkeypatch):
    client, sessions, headers, (pid, _, _) = live
    monkeypatch.setenv('DATA_CONNECTOR_SECRET_QW_TEST', 'test-key')
    with sessions() as db:
        project = db.get(Project, pid)
        db.add(DataSource(name='其他项目的天气', tenant_id=project.tenant_id, source_kind='api',
                          connector_key='qweather', status='active', credential_ref='qw_test',
                          scope_config={'project_ids': [pid + 100]}))
        db.commit()
    assert client.get(f'/projects/{pid}/weather-forecast', headers=headers).json()['data']['status'] == 'not_configured'
