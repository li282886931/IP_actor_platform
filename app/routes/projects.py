from app.core.responses import json_ok
from app.core.dependencies import project_context, project_write_context
from app.database import get_db
from app.models import Artist
from app.models import Project
from app.models import ProjectVersion
from app.models import Venue
from app.schemas import ProjectIn
from app.services import next_project_version_no
from app.services import project_input_snapshot
from app.services import serialize_project
from app.services import serialize_version
from app.services.collaboration import project_access
from app.services.public_collection import plan_project_collection
from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from sqlalchemy.orm import Session


router = APIRouter()


def project_fields(db, ctx, project):
    try:
        project_access(db, ctx, project.id, duty="finance")
    except HTTPException:
        return {key: getattr(project, key) for key in (
            'id', 'name', 'type', 'status', 'city', 'venue_id', 'venue', 'schedule', 'artist_id', 'artist_name',
        )}, False
    return serialize_project(project), True


def check_reference_ids(db, ctx, payload):
    if payload.artist_id and not db.get(Artist, payload.artist_id):
        raise HTTPException(404, '艺人不存在')
    if payload.venue_id and not db.query(Venue).filter_by(id=payload.venue_id, tenant_id=ctx.tenant.id).first():
        raise HTTPException(404, '场馆不存在')
    if payload.source_project_id:
        project_access(db, ctx, payload.source_project_id)


@router.get('/projects')
def list_projects(db: Session = Depends(get_db), ctx=Depends(project_context)):
    result = []
    if ctx.user.group_code in {"root", "Audience"}:
        raise HTTPException(403, "当前角色没有内部项目列表权限")
    for project in db.query(Project).filter_by(tenant_id=ctx.tenant.id).order_by(Project.id.desc()):
        try:
            project_access(db, ctx, project.id)
        except HTTPException:
            continue
        result.append(project_fields(db, ctx, project)[0])
    return json_ok(result)

@router.post('/projects')
def create_project(payload: ProjectIn, db: Session = Depends(get_db), ctx=Depends(project_write_context)):
    tenant, user = ctx.tenant, ctx.user
    check_reference_ids(db, ctx, payload)
    project = Project(
        tenant_id=tenant.id,
        name=payload.name,
        type=payload.type or 'concert',
        status='draft',
        artist_id=payload.artist_id,
        artist_name=payload.artist_name or '',
        city=payload.city or '',
        venue_id=payload.venue_id,
        venue=payload.venue or '',
        source_project_id=payload.source_project_id,
        schedule=payload.schedule or '',
        expected_attendance=payload.expected_attendance,
        avg_ticket_price=payload.avg_ticket_price,
        artist_fee=payload.artist_fee,
        venue_cost=payload.venue_cost,
        marketing_cost=payload.marketing_cost,
        production_cost=payload.production_cost,
        available_funds=payload.available_funds,
        venue_capacity=payload.venue_capacity,
        ticket_tiers=payload.ticket_tiers,
        conservative_occupancy_rate=payload.conservative_occupancy_rate,
        neutral_occupancy_rate=payload.neutral_occupancy_rate,
        optimistic_occupancy_rate=payload.optimistic_occupancy_rate,
        created_by=user.id,
    )
    db.add(project)
    db.flush()

    version = ProjectVersion(
        project_id=project.id,
        version_no=1,
        input_snapshot=project_input_snapshot(project),
        finance_result=None,
        status='draft',
        created_by=user.id,
    )
    db.add(version)
    db.flush()
    project.current_version_id = version.id
    db.commit()
    db.refresh(project)
    plan_project_collection(db, project, trigger='project_created')
    db.commit()
    return json_ok(serialize_project(project))

@router.get('/projects/{project_id}')
def get_project(project_id: int, db: Session = Depends(get_db), ctx=Depends(project_context)):
    if ctx.user.group_code == "root":
        raise HTTPException(403, "管理员不直接查看业务项目")
    project = project_access(db, ctx, project_id)
    data, has_finance = project_fields(db, ctx, project)
    current_version = None
    if has_finance and project.current_version_id:
        current_version = db.query(ProjectVersion).filter_by(
            id=project.current_version_id, project_id=project.id).first()
    data["current_version"] = serialize_version(current_version) if current_version else None
    return json_ok(data)

@router.get('/projects/{project_id}/versions')
def list_project_versions(project_id: int, db: Session = Depends(get_db), ctx=Depends(project_context)):
    if ctx.user.group_code not in {"Organizer", "Investor"}:
        raise HTTPException(403, "当前角色没有项目版本权限")
    project_access(db, ctx, project_id, duty="finance")
    versions = db.query(ProjectVersion).filter(ProjectVersion.project_id == project_id).order_by(ProjectVersion.version_no.asc()).all()
    return json_ok([serialize_version(version) for version in versions])

@router.post('/projects/{project_id}/versions')
def create_project_version(project_id: int, payload: ProjectIn, db: Session = Depends(get_db), ctx=Depends(project_write_context)):
    user = ctx.user
    project = project_access(db, ctx, project_id, duty="manage")
    project_access(db, ctx, project_id, duty="finance")
    check_reference_ids(db, ctx, payload)

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(project, field, value)

    version = ProjectVersion(
        project_id=project.id,
        version_no=next_project_version_no(db, project.id),
        input_snapshot=project_input_snapshot(project),
        finance_result=None,
        status='draft',
        created_by=user.id,
    )
    db.add(version)
    db.flush()
    project.current_version_id = version.id
    db.commit()
    db.refresh(version)
    return json_ok(serialize_version(version))
