import io
import zipfile
from typing import Optional
from urllib.parse import quote
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session
from app.core.responses import json_ok
from app.database import get_db
from app.models import Evidence, Project, ProjectVersion
from app.schemas import ProjectAnalysisJobIn
from app.services import live_analysis, next_project_version_no
from app.services.finance import project_input_snapshot
from app.services import report_suites as suites

router=APIRouter()


def context(db, authorization, tenant, project_id):
    ctx, project=live_analysis.context_for_project(db,authorization,tenant,project_id)
    suites.access(db,ctx,project_id)
    return ctx,project


@router.post('/projects/{project_id}/report-suites/analyze')
def analyze(project_id:int, payload:ProjectAnalysisJobIn, db:Session=Depends(get_db),
            authorization:Optional[str]=Header(default=None),x_tenant_id:Optional[str]=Header(default=None)):
    ctx,project=context(db,authorization,x_tenant_id,project_id)
    # Freeze current project input when no version exists; absent finance remains absent.
    db.query(Project).filter_by(id=project.id).with_for_update().one()
    if not project.current_version_id and not payload.version_id:
        version=ProjectVersion(project_id=project.id,version_no=next_project_version_no(db,project.id),
            input_snapshot=project_input_snapshot(project),finance_result={'status':'pending_input'},created_by=ctx.user.id)
        db.add(version);db.flush();project.current_version_id=version.id;db.commit()
    from app.routes.intelligence import create_project_analysis_job
    return create_project_analysis_job(project_id,payload,db,authorization,x_tenant_id)


@router.get('/projects/{project_id}/report-suites')
def listing(project_id:int,db:Session=Depends(get_db),authorization:Optional[str]=Header(default=None),
            x_tenant_id:Optional[str]=Header(default=None)):
    ctx,_=context(db,authorization,x_tenant_id,project_id)
    rows=db.query(Evidence).filter_by(project_id=project_id,evidence_type='report_suite',uploaded_by=ctx.user.id).order_by(Evidence.id.desc()).all()
    visible=[]
    for row in rows:
        try:
            suites.check_snapshot(db,ctx,row.meta['snapshot'])
        except HTTPException:
            continue
        visible.append(suites.serialize(row))
    return json_ok(visible)


@router.post('/projects/{project_id}/report-suites/{suite_id}/retry')
def retry(project_id:int,suite_id:int,db:Session=Depends(get_db),authorization:Optional[str]=Header(default=None),
          x_tenant_id:Optional[str]=Header(default=None)):
    ctx,_=context(db,authorization,x_tenant_id,project_id)
    db.query(Project).filter_by(id=project_id).with_for_update().one()
    row=suites.get(db,ctx,project_id,suite_id)
    suites.generate_files(row);db.commit()
    return json_ok(suites.serialize(row))


@router.get('/projects/{project_id}/report-suites/{suite_id}/download')
def download(project_id:int,suite_id:int,file:Optional[str]=None,preview:bool=False,db:Session=Depends(get_db),
             authorization:Optional[str]=Header(default=None),x_tenant_id:Optional[str]=Header(default=None)):
    ctx,_=context(db,authorization,x_tenant_id,project_id)
    row=suites.get(db,ctx,project_id,suite_id)
    selected=[f for f in row.meta['files'] if not file or f['key']==file]
    if not selected:
        raise HTTPException(404,'报告不存在')
    if any(f['status']!='completed' for f in selected):
        raise HTTPException(409,'报告尚未生成完成，请重试')
    try:
        if file:
            item=selected[0];stored=item.get('preview') if preview else item['storage']
            if not stored:raise HTTPException(409,'文本预览尚未生成，请重试')
            data=suites.bytes_for(stored);name=item['name']+('.pdf' if preview else '')
            content_type='application/pdf' if preview else item['content_type']
        else:
            buffer=io.BytesIO()
            with zipfile.ZipFile(buffer,'w',zipfile.ZIP_DEFLATED) as archive:
                for item in selected:
                    archive.writestr(item['name'],suites.bytes_for(item['storage']))
                    if item.get('preview'):archive.writestr(item['name']+'.pdf',suites.bytes_for(item['preview']))
            data=buffer.getvalue();name='锐音场-五份报告.zip';content_type='application/zip'
    except (OSError,ValueError):
        raise HTTPException(502,'报告读取失败，请重试') from None
    return Response(data,media_type=content_type,headers={'Content-Disposition':"attachment; filename*=UTF-8''"+quote(name),
        'Cache-Control':'private, no-store'})
