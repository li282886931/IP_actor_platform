from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from app.integrations.builtin_skills import SKILL_KEYS, hook_segments, register_builtin_skills, calibration, authorize
from app.integrations import connector_runtime
from app.models import ConnectorDefinition, DataSource, DataAsset, DataRecord, Evidence, ProjectActual, ProjectVersion, Project
from test_live_analysis import live
from test_project_data import seed
from test_collaboration import collaboration


def register(sessions, pid, key, **scope):
    with sessions() as db:
        project = db.get(Project, pid)
        definition = db.query(ConnectorDefinition).filter_by(key=key).one()
        assert definition.availability == 'available'
        source = DataSource(tenant_id=project.tenant_id, name=key, connector_key=key,
                            source_kind='skill', definition_id=definition.id, status='active',
                            scope_config={'project_ids': [pid], 'roles': ['Organizer'], **scope})
        assert connector_runtime.test_registration(source, definition)['ok']
        db.add(source); db.commit()
        return source.id


def job(client, headers, pid, sid, key, **parameters):
    return client.post('/external-data/jobs', headers=headers, json={
        'project_id': pid, 'source_type': 'skill', 'provider': key, 'query': '项目资料归纳',
        'parameters': {'data_source_id': sid, **parameters}})


@pytest.mark.parametrize('key', sorted(SKILL_KEYS))
def test_all_builtins_execute_and_deduplicate(live, key, monkeypatch):
    client, sessions, headers, (pid, _, _) = live
    seed(sessions, pid, count=3)
    sid = register(sessions, pid, key)
    monkeypatch.setattr('app.integrations.live_reads.request_json', lambda *a, **k: pytest.fail('local skill called network'))
    ids = []
    for _ in range(2):
        created = job(client, headers, pid, sid, key)
        assert created.status_code == 200, created.text
        jid = created.json()['data']['id']
        executed = client.post(f'/external-data/jobs/{jid}/run', headers=headers)
        assert executed.status_code == 200, executed.text
        data = executed.json()['data']
        assert data['status'] == 'completed', data
        assert data['result']['network_called'] is False
        asset = data['result']['asset']
        value = asset['records'][0]['value_json']
        assert value['requires_human_verification'] and not value['financial_inputs_updated']
        assert 'private-value' not in str(data)
        if key in {'hook_analyzer_skill', 'review_calibration_skill', 'audience_profile_skill', 'risk_classification_skill', 'city_analysis_skill'}:
            assert value['status'] == 'pending_input'
        ids.append(asset['id'])
        assert client.get(f'/external-data/jobs/{jid}').status_code == 401
        assert client.get(f'/external-data/jobs/{jid}', headers=headers).status_code == 200
        assert all(r['id'] != asset['id'] for r in client.get('/data-assets').json()['data'])
        assert all(r['asset_id'] != asset['id'] for r in client.get('/data-records').json()['data'])
        assert all(r['id'] != data['result']['evidence_id'] for r in client.get('/evidences').json()['data'])
    assert ids[0] == ids[1]
    with sessions() as db:
        assert db.query(DataAsset).filter_by(data_source_id=sid).count() == 1
        assert db.query(Evidence).filter_by(project_id=pid, source=f'connector-source:{sid}').count() == 1


def test_auth_scope_and_revoke_apply_to_completed_results(live):
    client, sessions, headers, (pid, _, _) = live
    key = 'market_research_skill'; sid = register(sessions, pid, key)
    assert job(client, {}, pid, sid, key).status_code == 401
    assert job(client, headers, pid + 999, sid, key).status_code == 403
    created = job(client, headers, pid, sid, key).json()['data']
    assert client.post(f"/external-data/jobs/{created['id']}/run", headers=headers).status_code == 200
    assert all(r['id'] != created['id'] for r in client.get('/external-data/jobs').json()['data'])
    with sessions() as db:
        db.get(DataSource, sid).scope_config = {'roles': ['Artist']}; db.commit()
    for suffix in ('', '/run'):
        result = (client.get if not suffix else client.post)(f"/external-data/jobs/{created['id']}{suffix}", headers=headers)
        assert result.status_code == 403
    assert all(r['id'] != created['id'] for r in client.get('/external-data/jobs', headers=headers).json()['data'])


def test_skill_registry_restores_after_restart(monkeypatch):
    monkeypatch.setattr(connector_runtime, 'SKILL_RUNNER_REGISTRY', {})
    register_builtin_skills()
    assert set(connector_runtime.SKILL_RUNNER_REGISTRY) == SKILL_KEYS
    assert 'custom_skill' not in connector_runtime.SKILL_RUNNER_REGISTRY


def test_hook_clips_first_three_seconds_and_preserves_gaps():
    result = hook_segments({'breakdown': {'segments': [
        {'start': 0, 'end': 1, 'description': '开场'}, {'start': 2, 'end': 4}, {'start': 4, 'end': 5}]}})
    assert result['covered_seconds'] == 2
    assert result['segment_count'] == 2
    assert result['segments'][-1]['end'] == 3


def test_hook_supports_existing_breakdown_contract():
    result = hook_segments({'breakdown': {'segments': [{'start_time': 0, 'end_time': 5,
        'visual_content': '实际分镜', 'speech_text': '开场口播', 'frame_urls': ['https://example.org/frame']} ]}})
    assert result['covered_seconds'] == 3
    assert result['segments'][0]['description'] == '实际分镜'
    assert result['segments'][0]['frame_urls'] == ['https://example.org/frame']


def test_origin_source_revocation_hides_stored_result(live):
    client, sessions, headers, (pid, _, _) = live
    origin, _ = seed(sessions, pid)
    sid = register(sessions, pid, 'market_research_skill')
    created = job(client, headers, pid, sid, 'market_research_skill').json()['data']
    completed = client.post(f"/external-data/jobs/{created['id']}/run", headers=headers).json()['data']
    with sessions() as db:
        db.get(DataSource, origin).status = 'revoked'; db.commit()
    assert client.get(f"/external-data/jobs/{created['id']}", headers=headers).status_code == 403
    assert all(r['id'] != completed['result']['asset']['id'] for r in client.get('/data-assets', headers=headers).json()['data'])


@pytest.mark.parametrize('segments', [[{'start': 0, 'end': float('nan')}],
    [{'start': True, 'end': 3}], [{'start': -1, 'end': 3}],
    [{'start': 0, 'end': 2}, {'start': 1, 'end': 3}], [{'start': 3, 'end': 2}], [None]])
def test_hook_rejects_invalid_intervals(segments):
    with pytest.raises(ValueError):
        hook_segments({'breakdown': {'segments': segments}})


def test_calibration_requires_verified_settlement_and_real_forecast(live):
    _, sessions, _, (pid, _, _) = live
    with sessions() as db:
        project = db.get(Project, pid)
        db.add(ProjectVersion(project_id=pid, version_no=1, input_snapshot={}, finance_result={'scenarios': {
            'neutral': {'revenue': 100, 'cost': 70, 'profit': 30}}}))
        actual = ProjectActual(project_id=pid, status='pending', settled_at=datetime(2026, 12, 1),
                               actual_revenue=120, actual_cost=80, actual_profit=40)
        db.add(actual); db.flush()
        assert calibration(db, project)['status'] == 'pending_input'
        actual.status = 'verified'
        result = calibration(db, project)
        assert [r['difference'] for r in result['comparisons']] == [20, 10, 10]
        assert result['status'] == 'needs_review'


def test_calibration_requires_finance_duty(collaboration):
    _, sessions, identities, pid, _, _, _, grant = collaboration
    grant('brand_user')
    with sessions() as db:
        from app.services.auth import resolve_request_context
        ctx = resolve_request_context(db, authorization=identities['brand_user'][0]['Authorization'])
        source = SimpleNamespace(tenant_id=ctx.tenant.id, scope_config={}, connector_key='review_calibration_skill')
        with pytest.raises(HTTPException) as error:
            authorize(db, ctx, pid, source)
        assert error.value.status_code == 403
