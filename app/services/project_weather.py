"""Read a city forecast for an authorized project without creating evidence."""
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from urllib.parse import urlsplit

import requests
from fastapi import HTTPException

from app.infrastructure.cache import redis_get_json, redis_set_json
from app.integrations.connectors import fetch_qweather_daily_forecast, resolve_connector_credential
from app.integrations.qweather import city_lookup_url
from app.models import DataSource

CHINA_TIME = timezone(timedelta(hours=8))


def _city_name(value):
    return value.strip().removesuffix('市') if isinstance(value, str) else ''


def _lookup_city(city, credential):
    response = requests.get(
        city_lookup_url(), params={'location': city, 'range': 'cn', 'number': 20, 'lang': 'zh'},
        headers={'X-QW-Api-Key': credential}, timeout=8, allow_redirects=False,
    )
    response.raise_for_status()
    payload = response.json()
    if payload.get('code') == '404':
        return None
    if payload.get('code') != '200':
        raise ValueError('Weather city lookup failed')
    matches = {
        str(item['id']): item for item in payload.get('location', [])
        if _city_name(item.get('name')) == _city_name(city) and str(item.get('id', '')).isdigit()
    }
    return next(iter(matches.values())) if len(matches) == 1 else None


def _iso_date(value):
    try:
        return date.fromisoformat((value or '')[:10]).isoformat()
    except (ValueError, TypeError):
        return None


def _public_link(value):
    if isinstance(value, str):
        try:
            parsed = urlsplit(value)
            if parsed.scheme == 'https' and parsed.netloc in {'qweather.com', 'www.qweather.com'}:
                return value
        except ValueError:
            pass
    return None


def project_forecast(db, ctx, project):
    city = (project.city or '').strip()
    schedule_date = _iso_date(project.schedule)
    result = {'project_id': project.id, 'city': city, 'schedule_date': schedule_date,
              'source': '和风天气', 'daily': []}
    if not city:
        return {**result, 'status': 'needs_city'}

    sources = db.query(DataSource).filter_by(
        tenant_id=ctx.tenant.id, connector_key='qweather', status='active',
    ).order_by(DataSource.id)
    for source in sources:
        scope = source.scope_config or {}
        if scope.get('project_ids') and project.id not in scope['project_ids']:
            continue
        if scope.get('roles') and ctx.user.group_code not in scope['roles']:
            continue
        credential = resolve_connector_credential('qweather', source.credential_ref)
        if credential:
            break
    else:
        return {**result, 'status': 'not_configured'}

    today = datetime.now(CHINA_TIME).date().isoformat()
    city_key = sha256(_city_name(city).encode()).hexdigest()[:20]
    cache_key = f'project-weather:v1:{ctx.tenant.id}:{source.id}:{today}:{city_key}'
    forecast = redis_get_json(cache_key)
    if not forecast:
        try:
            location = _lookup_city(city, credential)
            if location is None:
                return {**result, 'status': 'city_unresolved'}
            upstream = fetch_qweather_daily_forecast(credential, {'location': str(location['id'])}, requests.get)
            metadata = upstream['raw_payload']
            daily = [record['value_json'] for record in upstream['records']
                     if (_iso_date(record['value_json']['date']) or '') >= today][:3]
            if not daily:
                return {**result, 'status': 'no_forecast'}
            updated_at = metadata.get('updateTime')
            forecast = {'daily': daily, 'location': ' · '.join(
                str(location[k]) for k in ('adm1', 'name') if location.get(k)),
                'updated_at': updated_at if isinstance(updated_at, str) else None,
                'source_url': _public_link(metadata.get('fxLink'))}
        except (ValueError, TypeError, AttributeError, KeyError, requests.RequestException) as exc:
            raise HTTPException(502, '和风天气加载失败，请重试。') from exc
        redis_set_json(cache_key, forecast, ttl_seconds=1200)
    return {**result, **forecast, 'status': 'ready',
            'event_day_available': any(day['date'] == schedule_date for day in forecast['daily'])}
