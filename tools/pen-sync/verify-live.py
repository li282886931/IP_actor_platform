"""Verify the published Web and existing report downloads without changing records."""
import json, hashlib, re
from pathlib import Path
import requests
base='https://ruiyinchang.com'
session=requests.Session();session.trust_env=False
checks=[]
for path in ['/','/login','/workbench/B02','/healthz','/api/auth/captcha']:
    response=session.get(base+path,timeout=30)
    assert response.status_code==200,(path,response.status_code)
    checks.append({'path':path,'status':response.status_code})
html=session.get(base,timeout=30).text
for asset in re.findall(r'(?:src|href)="(/assets/[^"]+)"',html):
    remote=session.get(base+asset,timeout=30);assert remote.status_code==200
    local=Path('starhub-web/dist')/asset.removeprefix('/')
    assert hashlib.sha256(remote.content).digest()==hashlib.sha256(local.read_bytes()).digest()
    checks.append({'path':asset,'status':200,'sha256_matches':True})
actor=next(s for s in json.loads(Path('/tmp/ruiyin-pen-qa-sessions.json').read_text()) if s['user']['group_code']=='Organizer')
headers={'Authorization':'Bearer '+actor['token'],'X-Tenant-Id':str(actor['current_tenant']['id'])}
pid=actor['project_id']
for path in ['/decision/workspace',f'/projects/{pid}/data-context',f'/projects/{pid}/report-suites']:
    response=session.get(base+'/api'+path,headers=headers,timeout=60)
    assert response.status_code==200,(path,response.status_code)
    data=response.json()['data'];checks.append({'path':'/api'+path,'status':200})
    if path.endswith('/report-suites'):
        suites=data
suite=next((s for s in suites if s['status']=='completed'),None)
if suite:
    path=f'/projects/{pid}/report-suites/{suite["id"]}/download'
    download=session.get(base+'/api'+path,headers=headers,timeout=90)
    assert download.status_code==200 and download.content.startswith(b'PK')
    checks.append({'path':'/api'+path,'status':200,'bytes':len(download.content)})
    anonymous=session.get(base+'/api'+path,timeout=30);assert anonymous.status_code in [401,403]
    checks.append({'path':'anonymous report download','status':anonymous.status_code})
out=Path('deliverables/锐音场-uni-app-x替换/验收/live-audit.json')
out.write_text(json.dumps({'checks':checks,'scope':'页面、资源、资料与已有报告只读检查；未生成新报告或修改业务记录'},ensure_ascii=False,indent=2))
print(json.dumps({'checks':len(checks),'existing_report_download':bool(suite)},ensure_ascii=False))
