"""Five-file archives; project-row locking serializes creation and retries."""
import copy
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from fastapi import HTTPException
from app.documents import report_suite as documents
from app.integrations import object_storage as storage
from app.models import Evidence, Project, Fact, Risk, Gate, Task, Assumption, DataSource
from app.services.collaboration import project_access
from app.services.project_data import snapshot_access


def access(db, ctx, project_id):
    if ctx.user.group_code not in {'Organizer', 'Investor'}:
        raise HTTPException(403, '缺少项目财务报告权限')
    return project_access(db, ctx, project_id, duty='finance')


def check_snapshot(db, ctx, snapshot):
    snapshot_access(db, ctx, snapshot.get('connected_data'))
    for source_id in snapshot.get('source_ids', []):
        source = db.query(DataSource).filter_by(id=source_id, tenant_id=ctx.tenant.id).first()
        scope = source.scope_config or {} if source else {}
        if (not source or source.status != 'active' or
            scope.get('roles') and ctx.user.group_code not in scope['roles'] or
            scope.get('project_ids') and snapshot['project_id'] not in scope['project_ids']):
            raise HTTPException(403, '报告数据来源授权已变更，请重新分析或联系管理员')


def snapshot_for(db, project, version, job, ctx):
    def rows(model, fields):
        return [{field: getattr(row, field) for field in fields}
                for row in db.query(model).filter_by(project_id=project.id).order_by(model.id).all()]
    connected = (job.result or {}).get('connected_data')
    evidence_rows = []
    evidence_source_ids = set()
    for e in db.query(Evidence).filter_by(project_id=project.id).order_by(Evidence.id):
        if e.source == 'system' or e.evidence_type == 'report_suite':
            continue
        meta = e.meta or {}
        if e.source.startswith('live-source:'):
            try:
                source_id = int(e.source.split(':',1)[1])
                check_snapshot(db,ctx,{'project_id':project.id,'source_ids':[source_id]})
            except (HTTPException,ValueError):
                continue
            evidence_source_ids.add(source_id)
        evidence_rows.append({'id': e.id, 'name': e.name, 'source': e.source, 'status': e.status,
                              **{k: meta.get(k) for k in ['published_at','captured_at','artist','city','show','content_hash']},
                              'source_url':meta.get('source_url') or meta.get('source_uri') or e.file_url})
    result = {k:v for k,v in (job.result or {}).items() if k != 'report_suite'}
    source_ids = evidence_source_ids | {s['source_id'] for s in (connected or {}).get('sources', [])}
    source_ids.update(r['source_id'] for r in result.get('live_readings',[]) if r.get('source_id'))
    return json.loads(json.dumps({'project_id': project.id, 'project': version.input_snapshot or {},
        'finance': version.finance_result or {}, 'analysis': result, 'connected_data': connected,
        'source_ids': sorted(source_ids), 'evidences': evidence_rows,
        'facts': rows(Fact, ['id','title','content','source','status']),
        'risks': rows(Risk, ['id','title','level','mitigation','status']),
        'gates': rows(Gate, ['id','name','status','required_evidence']),
        'tasks': rows(Task, ['id','title','description','assignee_id','due_date','status','result']),
        'assumptions': rows(Assumption, ['id','title','content','status']),
        'rule_version': documents.RULE_VERSION, 'template_hash': documents.template_hash()}, default=str))


def serialize(row):
    meta = row.meta
    return {'id': row.id, 'project_id': row.project_id, 'version_id': meta['version_id'],
            'analysis_job_id': meta['analysis_job_id'], 'status': meta['status'],
            'created_at': meta['created_at'], 'data_status': meta['data_status'],
            'template_hash': meta['snapshot']['template_hash'], 'input_hash': meta['input_hash'],
            'files': [{k:v for k,v in f.items() if k in {'key','title','name','status','sha256','size','error','preview_status'}}
                      for f in meta['files']],
            'download_url': f'/projects/{row.project_id}/report-suites/{row.id}/download'}


def generate_files(row):
    meta = copy.deepcopy(row.meta)
    for file in meta['files']:
        if file['status'] == 'completed' and (file['key'] == 'R01' or file.get('preview_status') == 'completed'):
            continue
        try:
            key = f"projects/{row.project_id}/report-suites/{row.id}/{file['name']}"
            if file['status'] != 'completed':
                data = documents.build_report(file['key'], meta['snapshot'])
                stored = storage.store_generated_report(storage.current_oss_provider(), key, data, file['content_type'])
                file.update(status='completed', storage=stored, size=len(data), sha256=hashlib.sha256(data).hexdigest(), error='')
        except Exception:
            file.update(status='failed', error='报告生成或存储失败，请重试')
        if file['status'] == 'completed' and file['key'] != 'R01':
            try:
                data = documents.build_pdf_preview(file['key'], meta['snapshot'])
                file['preview'] = storage.store_generated_report(storage.current_oss_provider(), key+'.pdf', data, 'application/pdf')
                file['preview_status'] = 'completed'
            except Exception:
                file['preview_status'] = 'failed'
    meta['status'] = 'completed' if all(f['status']=='completed' for f in meta['files']) else 'partial'
    row.meta = meta


def create(db, ctx, project, version, job):
    access(db, ctx, project.id)
    db.query(Project).filter_by(id=project.id).with_for_update().one()
    snapshot = snapshot_for(db, project, version, job, ctx)
    check_snapshot(db, ctx, snapshot)
    input_hash = hashlib.sha256(json.dumps(snapshot, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    existing = next((r for r in db.query(Evidence).filter_by(project_id=project.id, evidence_type='report_suite', uploaded_by=ctx.user.id)
                     if r.meta.get('input_hash')==input_hash and r.meta.get('version_id')==version.id), None)
    if existing:
        return existing
    files=[]
    for key,title in documents.TITLES.items():
        suffix='xlsx' if key=='R01' else 'docx'
        files.append({'key':key,'title':title,'name':f'{key}-{title}.{suffix}','status':'pending',
                      'content_type':'application/vnd.openxmlformats-officedocument.' + ('spreadsheetml.sheet' if suffix=='xlsx' else 'wordprocessingml.document')})
    row=Evidence(project_id=project.id, name='自动分析五份报告',file_url='',evidence_type='report_suite',source='system',
                 status='uploaded',uploaded_by=ctx.user.id,meta={'version_id':version.id,'analysis_job_id':job.id,
                 'created_at':datetime.now(timezone.utc).isoformat(),'input_hash':input_hash,'snapshot':snapshot,
                 'data_status':documents.finance_view(snapshot)['status'],'files':files,'status':'pending'})
    db.add(row); db.flush()
    generate_files(row)
    return row


def get(db, ctx, project_id, suite_id):
    access(db,ctx,project_id)
    row=db.query(Evidence).filter_by(id=suite_id,project_id=project_id,evidence_type='report_suite',uploaded_by=ctx.user.id).first()
    if not row:
        raise HTTPException(404,'报告归档不存在')
    check_snapshot(db,ctx,row.meta['snapshot'])
    return row


def bytes_for(stored):
    if stored.get('local_path'):
        path=Path(stored['local_path']).resolve()
        if not path.is_relative_to(Path(storage.local_report_storage_dir()).resolve()):
            raise HTTPException(500,'报告存储路径错误')
        return path.read_bytes()
    path=storage.download_object_to_tempfile(stored['provider'],stored['bucket'],stored['object_key'])
    try:
        return path.read_bytes()
    finally:
        path.unlink(missing_ok=True)
