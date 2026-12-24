"""Register and exercise built-ins on the existing authorized production project."""
import json
from pathlib import Path
import requests

root = Path(__file__).resolve().parents[2]
work = Path('/tmp/ruiyin-skills-release')
out = root / 'deliverables/锐音场-Skill启用验收-20261222'
out.mkdir(parents=True, exist_ok=True)
sessions = json.loads((work / 'qa-sessions.json').read_text())
actor = next(s for s in sessions if s['user']['group_code'] == 'Organizer')
admin = next(s for s in sessions if s['user']['group_code'] == 'root'
             and s['current_tenant']['id'] == actor['current_tenant']['id'])
pid = actor['project_id']
base = 'https://ruiyinchang.com/api'
http = requests.Session()
http.trust_env = False


def headers(session):
    return {'Authorization': 'Bearer ' + session['token'],
            'X-Tenant-Id': str(session['current_tenant']['id'])}


def call(method, route, session, payload=None):
    response = http.request(method, base + route, headers=headers(session), json=payload, timeout=90)
    assert response.status_code == 200, (route, response.status_code, response.text[:400])
    return response.json()['data']


keys = {'market_research_skill', 'ip_research_skill', 'audience_profile_skill',
        'city_analysis_skill', 'content_strategy_skill', 'hook_analyzer_skill',
        'risk_classification_skill', 'case_retrieval_skill', 'report_synthesis_skill', 'review_calibration_skill'}
catalog = call('GET', '/connector-definitions?source_kind=skill', admin)
selected = [d for d in catalog if d['key'] in keys]
assert len(selected) == 10
report = {'project_id': pid, 'tenant_id': actor['current_tenant']['id'],
          'runner_account': actor['user']['account'], 'checks': [], 'skills': []}
for definition in selected:
    assert definition['availability'] == 'available'
    source = definition.get('registration')
    if not source:
        source = call('POST', '/data-sources/register', admin, {
            'definition_key': definition['key'], 'name': definition['name'], 'credential_ref': '',
            'scope_config': {'project_ids': [pid], 'roles': ['Organizer', 'Investor']}, 'schedule_config': {}})
    sid = source['id']
    source = call('POST', f'/data-sources/{sid}/test', admin)
    assert source['last_test_result']['ok']
    source = call('POST', f'/data-sources/{sid}/activate', admin)
    assert source['status'] == 'active' and source['credential_status'] == 'not_required'
    ids = []
    for repeat in range(2):
        created = call('POST', '/external-data/jobs', actor, {
            'project_id': pid, 'source_type': 'skill', 'provider': definition['key'],
            'query': '已授权项目资料归纳', 'purpose': 'builtin_skill_acceptance',
            'parameters': {'data_source_id': sid}})
        result = call('POST', f"/external-data/jobs/{created['id']}/run", actor)
        assert result['status'] == 'completed', result
        assert result['result']['network_called'] is False
        asset = result['result']['asset']; ids.append(asset['id'])
        value = asset['records'][0]['value_json']
        assert value['requires_human_verification'] and not value['financial_inputs_updated']
        denied = http.get(base + f"/external-data/jobs/{created['id']}", timeout=30)
        assert denied.status_code == 401
        if repeat == 0:
            report['skills'].append({'key': definition['key'], 'name': definition['name'],
                'source_id': sid, 'registration_status': source['status'], 'connection_test': True,
                'job_id': created['id'], 'execution_status': value['status'],
                'source_count': value.get('source_count'), 'record_count': value.get('record_count'),
                'reference_count': len(value.get('references', [])), 'missing_inputs': value.get('missing_inputs'),
                'network_called': False, 'asset_id': asset['id']})
    assert ids[0] == ids[1], (definition['key'], ids)
    report['skills'][-1]['repeat_asset_reused'] = True

final = call('GET', '/connector-definitions?source_kind=skill', admin)
assert all(d['registration']['status'] == 'active' for d in final if d['key'] in keys)
report['checks'].append({'name': '10项真实注册、连接测试与激活', 'passed': True})
report['checks'].append({'name': '20次实际执行、重复执行复用资产、未登录读取拒绝', 'passed': True})
for route in ['/healthz', '/api/ping', '/']:
    r = http.get('https://ruiyinchang.com' + route, timeout=30)
    assert r.status_code == 200
    report['checks'].append({'name': route, 'status': r.status_code})
(out / '线上验收.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
print(json.dumps({'active_skills': 10, 'real_executions': 20, 'deduplication_passed': 10,
                  'results': [{k: s[k] for k in ('key', 'execution_status', 'reference_count')} for s in report['skills']]}, ensure_ascii=False))
