"""Negative production checks: rejected requests must create no jobs."""
import json
from pathlib import Path
import requests

root = Path(__file__).resolve().parents[2]
out = root / 'deliverables/锐音场-Skill启用验收-20261222'
report = json.loads((out / '线上验收.json').read_text())
sessions = json.loads(Path('/tmp/ruiyin-skills-release/qa-sessions.json').read_text())
actor = next(s for s in sessions if s['user']['group_code'] == 'Organizer')
other = next(s for s in sessions if s['user']['group_code'] == 'Brand'
             and s['current_tenant']['id'] == actor['current_tenant']['id'])
skill = next(s for s in report['skills'] if s['key'] == 'market_research_skill')
base = 'https://ruiyinchang.com/api'
http = requests.Session(); http.trust_env = False


def headers(session):
    return {'Authorization': 'Bearer ' + session['token'],
            'X-Tenant-Id': str(session['current_tenant']['id'])}


payload = {'project_id': report['project_id'], 'source_type': 'skill',
           'provider': skill['key'], 'query': '权限校验', 'parameters': {'data_source_id': skill['source_id']}}
tests = [('未登录创建任务', 'POST', '/external-data/jobs', {}, payload, 401),
         ('其他角色创建任务', 'POST', '/external-data/jobs', headers(other), payload, 403),
         ('其他账号读取结果', 'GET', f"/external-data/jobs/{skill['job_id']}", headers(other), None, 403),
         ('其他账号执行任务', 'POST', f"/external-data/jobs/{skill['job_id']}/run", headers(other), None, 403),
         ('超出数据源项目范围', 'POST', '/external-data/jobs', headers(actor),
          {**payload, 'project_id': report['project_id'] + 999999}, 403)]
for name, method, route, request_headers, body, expected in tests:
    response = http.request(method, base + route, headers=request_headers, json=body, timeout=60)
    assert response.status_code == expected, (name, response.status_code)
    report['checks'].append({'name': name, 'status': response.status_code, 'passed': True})
asset_ids = {s['asset_id'] for s in report['skills']}
response = http.get(base + '/data-records', timeout=90)
assert response.status_code == 200
assert all(r['asset_id'] not in asset_ids for r in response.json()['data'])
report['checks'].append({'name': '未登录资料记录列表不暴露Skill摘要', 'passed': True})
(out / '线上验收.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
print('Production permission checks passed:', len(tests) + 1)
