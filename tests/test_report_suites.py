import io
import zipfile
import pytest
from docx import Document
from openpyxl import load_workbook
from test_live_analysis import live
from test_ai_user_isolation import login
from app.models import Evidence, Project, DataSource, Task
from app.documents import report_suite as docs
from app.services import report_suites


def analyze(client,headers,pid):
    response=client.post(f'/projects/{pid}/report-suites/analyze',headers=headers,json={'use_ai':False})
    assert response.status_code==200,response.text
    result=response.json()['data']['result']['report_suite']
    assert result['status'] in {'completed','partial'},result
    return result


def test_analysis_archives_five_editable_files_and_downloads_zip(live,monkeypatch):
    monkeypatch.setenv('OSS_PROVIDER','local-placeholder')
    client,sessions,headers,(pid,*_)=live
    with sessions() as db:
        db.add(Task(project_id=pid,title='补齐真实报价',description='书面确认',due_date='2027-01-01'))
        db.commit()
    suite=analyze(client,headers,pid)
    assert suite['status']=='completed'
    assert len(suite['files'])==5
    assert suite['data_status']=='数据待补齐'
    base=f'/projects/{pid}/report-suites/{suite["id"]}/download'
    response=client.get(base,headers=headers)
    assert response.status_code==200
    assert response.headers['cache-control']=='private, no-store'
    archive=zipfile.ZipFile(io.BytesIO(response.content))
    assert len(archive.namelist())==9
    xlsx=load_workbook(io.BytesIO(archive.read('R01-市场背调与数据统计.xlsx')))
    assert len(xlsx.sheetnames)==13
    all_values=' '.join(str(c.value) for s in xlsx for row in s for c in row if c.value is not None)
    assert '实时研判项目' in all_values
    assert '拾光影歌' not in all_values and '昆明' not in all_values
    for name in archive.namelist():
        if name.endswith('.docx'):
            doc=Document(io.BytesIO(archive.read(name)))
            text=' '.join([p.text for p in doc.paragraphs]+[c.text for t in doc.tables for r in t.rows for c in r.cells])
            assert '实时研判项目' in text and '待补齐' in text
            assert '拾光影歌' not in text and '{{' not in text
    single=client.get(base+'?file=R05',headers=headers)
    assert single.content==archive.read('R05-优化与执行方案.docx')
    assert client.get(base+'?file=unknown',headers=headers).status_code==404
    listing=client.get(f'/projects/{pid}/report-suites',headers=headers).json()['data']
    assert listing[0]['id']==suite['id']
    assert 'local_path' not in str(listing) and 'file_url' not in str(listing)
    assert client.get(f'/evidences?project_id={pid}',headers=headers).json()['data']==[]


def test_repeated_analysis_dedupes_and_changed_version_archives_new(live,monkeypatch):
    monkeypatch.setenv('OSS_PROVIDER','local-placeholder')
    client,sessions,headers,(pid,*_)=live
    first=analyze(client,headers,pid)
    second=analyze(client,headers,pid)
    assert first['id']==second['id']
    with sessions() as db:
        db.add(Evidence(project_id=pid,name='新场馆公告',file_url='',source='official',status='needs_review'))
        db.commit()
    third=analyze(client,headers,pid)
    assert third['id']!=first['id']
    with sessions() as db:
        old=db.get(Evidence,first['id'])
        assert old.meta['input_hash']==first['input_hash']


def test_failure_keeps_successful_files_and_retry_uses_original_snapshot(live,monkeypatch):
    monkeypatch.setenv('OSS_PROVIDER','local-placeholder')
    client,sessions,headers,(pid,*_)=live
    original=docs.build_report
    calls=[]
    def failing(key,snapshot):
        calls.append(key)
        if key=='R03': raise ValueError('unavailable')
        return original(key,snapshot)
    monkeypatch.setattr(docs,'build_report',failing)
    suite=analyze(client,headers,pid)
    assert suite['status']=='partial'
    assert client.get(f'/projects/{pid}/report-suites/{suite["id"]}/download',headers=headers).status_code==409
    with sessions() as db:
        db.get(Project,pid).name='后续项目修改'
        db.commit()
    calls.clear()
    def success(key,snapshot):
        calls.append(key)
        assert snapshot['project']['name']=='实时研判项目'
        return original(key,snapshot)
    monkeypatch.setattr(docs,'build_report',success)
    result=client.post(f'/projects/{pid}/report-suites/{suite["id"]}/retry',headers=headers)
    assert result.status_code==200,result.text
    assert result.json()['data']['status']=='completed'
    assert calls==['R03']


def test_auth_owner_role_and_source_revocation_on_every_path(live,monkeypatch):
    monkeypatch.setenv('OSS_PROVIDER','local-placeholder')
    client,sessions,headers,(pid,source,*_)=live
    suite=analyze(client,headers,pid)
    paths=[f'/projects/{pid}/report-suites',f'/projects/{pid}/report-suites/{suite["id"]}/download']
    for path in paths:assert client.get(path).status_code in {401,403}
    other,_=login(client,monkeypatch,'artist_user')
    for path in paths:assert client.get(path,headers=other).status_code in {403,404}
    with sessions() as db:
        row=db.get(Evidence,suite['id']);meta=dict(row.meta);snap=dict(meta['snapshot'])
        snap['source_ids']=[source];meta['snapshot']=snap;row.meta=meta
        db.get(DataSource,source).status='revoked';db.commit()
    assert client.get(paths[0],headers=headers).json()['data']==[]
    assert client.get(paths[1],headers=headers).status_code==403
    assert client.post(f'/projects/{pid}/report-suites/{suite["id"]}/retry',headers=headers).status_code==403


def test_zero_missing_redline_and_template_sanitization():
    p={k:0 for k in ['expected_attendance','avg_ticket_price','artist_fee','venue_cost','marketing_cost','production_cost']}
    p['venue_capacity']=100
    snapshot={'project':p,'finance':{'status':'calculated','scenarios':{'neutral':{'profit':0}},'breakeven_attendance':51}}
    view=docs.finance_view(snapshot)
    assert view['profit']==0 and view['missing_fields']==[] and 'V2受阻' in view['redline']
    p['artist_fee']=None
    assert docs.finance_view(snapshot)['profit'] is None
    assert docs.shown(0)=='0' and docs.shown(None)=='待补齐'
    assert docs.clean('<think>secret</think>结论')=='结论'
    assert 'secret' not in docs.shown({'reasoning_content':'secret','result':'可核验结论'})
    book=load_workbook(docs.TEMPLATES/'R01.xlsx')
    assert all(c.value is None for s in book for row in s for c in row)


def test_preview_failure_retry_does_not_rebuild_docx(live,monkeypatch):
    monkeypatch.setenv('OSS_PROVIDER','local-placeholder')
    client,_,headers,(pid,*_)=live
    preview=docs.build_pdf_preview
    def broken(key,snapshot):raise RuntimeError('pdf unavailable')
    monkeypatch.setattr(docs,'build_pdf_preview',broken)
    suite=analyze(client,headers,pid)
    assert suite['status']=='completed' and suite['files'][1]['preview_status']=='failed'
    monkeypatch.setattr(docs,'build_pdf_preview',preview)
    monkeypatch.setattr(docs,'build_report',lambda *args:pytest.fail('successful files must remain unchanged'))
    response=client.post(f'/projects/{pid}/report-suites/{suite["id"]}/retry',headers=headers)
    assert response.status_code==200
    assert response.json()['data']['files'][1]['preview_status']=='completed'


def test_real_finance_zero_values_and_no_spreadsheet_formula_injection():
    p={k:0 for k in ['expected_attendance','avg_ticket_price','artist_fee','venue_cost','marketing_cost','production_cost']}
    p.update(name='=HYPERLINK("bad")',venue_capacity=100)
    snapshot={'project':p,'finance':{'status':'calculated','scenarios':{'neutral':{'profit':0}},'breakeven_attendance':0},
              'analysis':{},'facts':[],'risks':[],'tasks':[],'gates':[],'evidences':[]}
    workbook=load_workbook(io.BytesIO(docs.build_report('R01',snapshot)))
    project_cells=[c for s in workbook for row in s for c in row if c.value==p['name']]
    assert project_cells and all(c.data_type=='s' for c in project_cells)
    finance=workbook['财务口径']
    assert any(c.value==0 and c.data_type=='n' for row in finance for c in row)
    formulas=[c.value for row in finance for c in row if c.data_type=='f']
    assert len(formulas)==1
    # Formula inputs are four real zero costs, never absent costs converted into zero.
    p['artist_fee']=None
    missing=load_workbook(io.BytesIO(docs.build_report('R01',snapshot)))['财务口径']
    assert not any(c.data_type=='f' for row in missing for c in row)
