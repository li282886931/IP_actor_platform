import io
import json
from datetime import datetime, timedelta
from types import SimpleNamespace
import pytest
from docx import Document

from test_live_analysis import live
from test_ai_user_isolation import login
from test_collaboration import collaboration
from app.models import DataAsset, DataRecord, DataSource, Project, ProjectVersion, Evidence
from app.services.project_data import build_project_data, data_prompt
from app.services.auth import resolve_request_context


def seed(sessions, pid, kind='baidu_search', count=1, **source_options):
    with sessions() as db:
        project = db.get(Project, pid)
        source = DataSource(tenant_id=project.tenant_id, name=f'{kind}-{count}', source_kind='api',
                            connector_key=kind, status='active', **source_options)
        db.add(source); db.flush()
        asset = DataAsset(tenant_id=project.tenant_id, project_id=pid, data_source_id=source.id,
                          asset_type='research', status='needs_review', visibility='project',
                          source_uri='https://official.example.org/show', captured_at=datetime(2026, 12, 1))
        db.add(asset); db.flush()
        for n in range(count):
            db.add(DataRecord(tenant_id=project.tenant_id, asset_id=asset.id, entity_type='project',
                entity_id=str(pid), metric_key='historical_performance', record_status='observed',
                value_json={'title': f'正式公告-{kind}-{n}', 'capacity': 1800, 'token': 'private-value'},
                lineage={'published_at': '2026-12-01'}))
        db.commit()
        return source.id, asset.id


def context(client, headers, pid):
    response = client.get(f'/projects/{pid}/data-context', headers=headers)
    assert response.status_code == 200, response.text
    assert 'private-value' not in response.text
    return response.json()['data']


def test_all_connector_kinds_feed_agent_without_explicit_live_reads(live):
    client, sessions, headers, (pid, _, _) = live
    for kind in ['baidu_search', 'volcengine_search', 'amap', 'qweather', 'ticket_api', 'custom_future_kind']:
        seed(sessions, pid, kind)
    data = context(client, headers, pid)
    assert data['source_count'] == data['record_count'] == data['pending_count'] == 6
    assert data['financial_inputs_updated'] is False
    assert {s['kind'] for s in data['sources']} >= {'volcengine_search', 'custom_future_kind'}
    result = client.post('/agent/chat', headers=headers, json={'project_id': pid, 'message': '下一步'}).json()['data']
    assert result['connected_data']['fingerprint'] == data['fingerprint']
    assert '正式公告-custom_future_kind' in result['answer']
    assert '核验' in result['answer']


def test_hash_includes_unshown_records_dedup_and_recapture_is_stable(live):
    client, sessions, headers, (pid, _, _) = live
    _, aid = seed(sessions, pid, count=12)
    first = context(client, headers, pid)
    assert first['record_count'] == 12
    assert first['sources'][0]['omitted_excerpt_count'] == 8
    with sessions() as db:
        last = db.query(DataRecord).filter_by(asset_id=aid).order_by(DataRecord.id.desc()).first()
        last.value_json = {**last.value_json, 'title': '尾部公告变更'}
        db.commit()
    second = context(client, headers, pid)
    assert first['fingerprint'] != second['fingerprint']
    with sessions() as db:
        db.get(DataAsset, aid).captured_at = datetime(2026, 12, 10)
        last = db.query(DataRecord).filter_by(asset_id=aid).first()
        db.add(DataRecord(tenant_id=last.tenant_id, asset_id=aid, entity_type=last.entity_type,
            entity_id=last.entity_id, metric_key=last.metric_key, record_status=last.record_status,
            value_json=last.value_json, lineage=last.lineage))
        db.commit()
    third = context(client, headers, pid)
    assert second['fingerprint'] == third['fingerprint']
    assert third['record_count'] == 12


def test_disabled_expired_private_foreign_scope_and_verified_records(live, monkeypatch):
    client, sessions, headers, (pid, _, _) = live
    sid, aid = seed(sessions, pid)
    _, expired = seed(sessions, pid, 'expired')
    _, hidden = seed(sessions, pid, 'role_private', scope_config={'roles': ['Investor']})
    _, unrelated = seed(sessions, pid, 'unrelated', scope_config={'project_ids': [999]})
    disabled, _ = seed(sessions, pid, 'disabled')
    with sessions() as db:
        db.get(DataAsset, aid).status = 'verified'
        db.query(DataRecord).filter_by(asset_id=aid).one().record_status = 'verified'
        db.get(DataAsset, expired).effective_until = datetime.utcnow() - timedelta(days=1)
        db.get(DataSource, disabled).status = 'disabled'
        db.commit()
    data = context(client, headers, pid)
    assert data['record_count'] == data['verified_count'] == 1
    assert data['pending_count'] == 0
    assert 'role_private' not in json.dumps(data) and 'unrelated' not in json.dumps(data)
    assert any(s['reason'] == '数据源已停用' for s in data['excluded_sources'])
    assert client.get(f'/projects/{pid}/data-context').status_code == 401
    other, _ = login(client, monkeypatch, 'brand_user')
    assert client.get(f'/projects/{pid}/data-context', headers=other).status_code == 403
    with sessions() as db:
        foreign = Project(name='其他项目', tenant_id=2, created_by=1)
        db.add(foreign); db.commit(); other_id = foreign.id
    assert client.get(f'/projects/{other_id}/data-context', headers=headers).status_code == 404


@pytest.mark.parametrize('route', ['/ai/generate', '/ai/generate/stream'])
def test_generation_prompt_cache_and_project_authorization(live, monkeypatch, route):
    from app.routes import ai
    client, sessions, headers, (pid, _, _) = live
    _, aid = seed(sessions, pid)
    cache = {}
    monkeypatch.setattr(ai, 'redis_get_json', cache.get)
    monkeypatch.setattr(ai, 'redis_set_json', lambda key, value: cache.update({key: value}))
    monkeypatch.delenv('DASHSCOPE_API_KEY', raising=False)
    monkeypatch.delenv('DASHSCOPE_API_TOKEN', raising=False)
    payload = {'project_id': pid, 'type': 'poster', 'generation_nonce': 'fixed'}
    response = client.post(route, headers=headers, json=payload)
    assert response.status_code == 200, response.text
    assert 'connected_data' in response.text and 'baidu_search' in response.text
    with sessions() as db:
        from app.models import AIGeneration
        generated = db.query(AIGeneration).order_by(AIGeneration.id.desc()).first()
        assert '正式公告-baidu_search' in generated.prompt
        db.query(DataRecord).filter_by(asset_id=aid).one().value_json = {'title': '修订公告'}
        db.commit()
    assert client.post(route, headers=headers, json=payload).status_code == 200
    assert len(cache) == 2
    other, _ = login(client, monkeypatch, 'brand_user')
    assert client.post(route, headers=other, json=payload).status_code == 403


def test_analysis_snapshot_and_report_appendix_include_sources(live):
    from app.documents.feasibility import build_reference_decision_report_docx
    from app.services.decision_platform import evaluate_decision, DEFAULT_CONFIG
    client, sessions, headers, (pid, _, _) = live
    seed(sessions, pid)
    with sessions() as db:
        project = db.get(Project, pid)
        version = ProjectVersion(project_id=pid, version_no=1, input_snapshot={}, finance_result={})
        db.add(version); db.flush(); project.current_version_id = version.id; db.commit()
    response = client.post(f'/projects/{pid}/analysis-jobs', headers=headers, json={})
    assert response.status_code == 200, response.text
    result = response.json()['data']['result']
    assert result['recommendation'] == 'conditional_advance'
    assert result['connected_data']['record_count'] == 1
    job_id = response.json()['data']['id']
    assert client.get(f'/projects/{pid}/analysis-jobs/{job_id}').status_code == 401
    with sessions() as db:
        report = build_reference_decision_report_docx(db.get(Project, pid), [], [], [], connected_data=result['connected_data'])
    text = '\n'.join(p.text for p in Document(io.BytesIO(report)).paragraphs)
    assert '正式公告-baidu_search' in text and '2026-12-01' in text
    assert result['connected_data']['fingerprint'] in text


def test_prompt_has_fair_source_excerpts_and_explicit_omission_counts(live):
    client, sessions, headers, (pid, _, _) = live
    seed(sessions, pid, 'large', 30)
    seed(sessions, pid, 'small', 1)
    data = context(client, headers, pid)
    prompt = data_prompt(data)
    assert '正式公告-small' in prompt and 'omitted_excerpt_count' in prompt
    assert data['record_count'] == 31 and data['source_count'] == 2


def test_decision_uses_immutable_data_snapshot_without_changing_finance(collaboration):
    from test_v5_decision import api, budget, rules, evaluate
    call, sessions, pid, _ = api(collaboration)
    _, aid = seed(sessions, pid)
    rule = call('post', '/decision/rules', {'request_key': 'data-rule', 'name': '规则',
                'config': rules(), 'source': '真实规则'})
    assert rule.status_code == 200, rule.text
    body = {'request_key': 'data-report', 'rule_version_id': rule.json()['data']['id'], 'inputs': budget()}
    response = call('post', f'/projects/{pid}/report', body)
    assert response.status_code == 200, response.text
    first = response.json()['data']
    assert first['result']['connected_data']['record_count'] == 1
    assert first['result']['data_review_required'] is True
    assert first['result']['finance'] == evaluate()['finance']
    with sessions() as db:
        db.query(DataRecord).filter_by(asset_id=aid).one().value_json = {'title': '后续修订公告'}
        db.commit()
    replay = call('get', f"/decision/reports/{first['id']}/replay").json()['data']
    assert replay['matches'] is True
    body['request_key'] = 'new-data-report'
    second = call('post', f'/projects/{pid}/report', body).json()['data']
    assert first['id'] != second['id']
    assert first['inputs']['connected_data']['fingerprint'] != second['inputs']['connected_data']['fingerprint']


def test_supplement_snapshot_tracks_data_and_preserves_real_calculation(collaboration):
    from test_product_supplement import prepare, config, inputs
    from app.services.product_supplement import collect_sources, assess
    client, sessions, identities, pid, eid, post = prepare(collaboration)
    seed(sessions, pid)
    c = post('config', {'request_key': 'source-config', 'config': config(eid)})
    assert c.status_code == 200, c.text
    values = inputs()
    for s in collect_sources(values):
        s['evidence_ids'] = [eid]
    response = post('assess', {'request_key': 'source-assessment', 'config_id': c.json()['data']['id'], 'inputs': values})
    assert response.status_code == 200, response.text
    snapshot = response.json()['data']['payload']
    assert snapshot['result']['connected_data']['record_count'] == 1
    assert snapshot['result']['finance'] == assess(values, config(eid))['finance']


def test_role_grants_do_not_expose_unscoped_private_records(collaboration):
    client, sessions, identities, pid, _, _, _, grant = collaboration
    seed(sessions, pid)
    assert grant('brand_user').status_code == 200
    data = context(client, identities['brand_user'][0], pid)
    assert data['record_count'] == 0 and not data['sources']
    _, aid = seed(sessions, pid, 'explicit_brand', scope_config={'roles': ['Brand']})
    data = context(client, identities['brand_user'][0], pid)
    assert data['record_count'] == 1
    assert data['sources'][0]['kind'] == 'explicit_brand'


def test_all_records_contribute_to_topic_and_numeric_summaries(live):
    client, sessions, headers, (pid, _, _) = live
    _, aid = seed(sessions, pid, count=8)
    with sessions() as db:
        last = db.query(DataRecord).filter_by(asset_id=aid).order_by(DataRecord.id.desc()).first()
        last.value_json = {'title': '取消演出并退票', 'capacity': 9000}
        db.commit()
    source = context(client, headers, pid)['sources'][0]
    assert source['topic_record_counts']['合规与履约'] == 1
    assert source['topic_record_counts']['票务与需求'] == 1
    numbers = next(iter(source['observed_numeric_ranges'].values()))
    assert numbers == {'count': 8, 'min': 1800, 'max': 9000}


def test_report_evidence_and_downloads_keep_connected_snapshot_private(collaboration):
    client, sessions, identities, pid, _, _, _, grant = collaboration
    with sessions() as db:
        evidence = Evidence(project_id=pid, name='报告.docx', file_url='oss://reports/private-report.docx', evidence_type='reference_decision_report',
                            meta={'connected_data': {'fingerprint': 'private'}, 'provider': 'minio',
                                  'bucket': 'reports', 'object_key': 'private-report.docx'})
        db.add(evidence); db.commit(); eid = evidence.id
    assert all(r['id'] != eid for r in client.get(f'/evidences?project_id={pid}').json()['data'])
    assert any(r['id'] == eid for r in client.get(f'/evidences?project_id={pid}', headers=identities['b_user'][0]).json()['data'])
    assert client.get(f'/reports/files/{eid}').status_code == 401
    assert client.post(f'/evidences/{eid}/parse-jobs', json={}).status_code == 401
    assert grant('brand_user').status_code == 200
    assert client.get(f'/evidences/{eid}/download-url', headers=identities['brand_user'][0]).status_code == 403


def test_saved_decision_report_cannot_bypass_source_role_scope(collaboration):
    from test_v5_decision import api, budget, rules
    call, sessions, pid, grant = api(collaboration)
    seed(sessions, pid, scope_config={'roles': ['Organizer']})
    assert grant('investor_user').status_code == 200
    rule = call('post', '/decision/rules', {'request_key': 'private-rule', 'name': '规则', 'config': rules(), 'source': '真实规则'}).json()['data']
    report = call('post', f'/projects/{pid}/report', {'request_key': 'private-report', 'rule_version_id': rule['id'], 'inputs': budget()}).json()['data']
    assert call('get', f'/projects/{pid}/report', account='investor_user').status_code == 403
    assert call('get', f"/decision/reports/{report['id']}/replay", account='investor_user').status_code == 403
