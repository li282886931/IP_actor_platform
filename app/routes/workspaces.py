"""Authenticated, read-only role workspaces scoped to the selected membership."""
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy import func, or_
from app.models import AudienceDemand
from app.schemas.audience_demand import current_month
from app.services.audience_demand import eligible_intents
from sqlalchemy.orm import Session

from app.core.responses import json_ok
from app.database import get_db
from app.models import Artist, CollaborationItem, DataAsset, DataQualityIssue, DataSource, Evidence, ExternalDataJob, Gate, Order, PersonalRecord, Project, ProjectVersion, Risk, Show, TenantMember, User, Venue
from app.services.auth import resolve_request_context
from app.services.brand_discovery import discovery_for_brand
from app.services.collaboration import item_access, project_access
from app.services.serializers import serialize_project, serialize_version
from app.services.workspaces import personal_summary, project_reviews
from app.routes.shows import serialize_show

router = APIRouter(prefix="/workspaces")


def authorized_projects(db, context, projects):
    visible = []
    for project in projects:
        try:
            project_access(db, context, project.id)
            visible.append(project)
        except HTTPException:
            continue
    return visible


def workspace_projects(db, context):
    return authorized_projects(db, context, db.query(Project).filter_by(
        tenant_id=context.tenant.id).order_by(Project.id.desc()).all())


def workspace_context(db, authorization, tenant_id, role):
    context = resolve_request_context(db, authorization=authorization or '', tenant_header=tenant_id)
    if context.user.group_code == 'root' or context.user.group_code != role:
        raise HTTPException(status_code=403, detail='Workspace access denied')
    return context


@router.get('/source-review')
def source_review(authorization: Optional[str] = Header(default=None),
                  x_tenant_id: Optional[str] = Header(default=None), db: Session = Depends(get_db)):
    context = resolve_request_context(db, authorization=authorization or '', tenant_header=x_tenant_id)
    if context.user.group_code != 'root':
        raise HTTPException(403, '缺少来源核验管理权限')
    assets = db.query(DataAsset).filter_by(tenant_id=context.tenant.id).order_by(DataAsset.id.desc()).limit(200).all()
    sources = {s.id: s for s in db.query(DataSource).filter_by(tenant_id=context.tenant.id)}
    return json_ok({'assets': [{'id': a.id, 'project_id': a.project_id, 'asset_type': a.asset_type,
        'source_name': sources[a.data_source_id].name if a.data_source_id in sources else '来源待确认',
        'source_uri': a.source_uri, 'status': a.status, 'captured_at': a.captured_at} for a in assets]})


@router.get("/investor")
def investor_workspace(
    authorization: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    context = workspace_context(db, authorization, x_tenant_id, 'Investor')
    projects = workspace_projects(db, context)
    ids = [p.id for p in projects]
    finance_ids = set()
    for project in projects:
        try:
            project_access(db, context, project.id, duty='finance')
            finance_ids.add(project.id)
        except HTTPException:
            continue
    risks, gates, evidence = {}, {}, {}
    if ids:
        for row in db.query(Risk).filter(Risk.project_id.in_(ids)).order_by(Risk.id).all():
            risks.setdefault(row.project_id, []).append({
                "id": row.id, "title": row.title, "level": row.level,
                "status": row.status, **({"mitigation": row.mitigation} if row.project_id in finance_ids else {}),
            })
        for row in db.query(Gate).filter(Gate.project_id.in_(ids)).order_by(Gate.id).all():
            gates.setdefault(row.project_id, []).append({
                "id": row.id, "name": row.name, "status": row.status,
                "owner_group": row.owner_group,
                **({"required_evidence": row.required_evidence} if row.project_id in finance_ids else {}),
            })
        for row in db.query(Evidence).filter(Evidence.project_id.in_(ids)).all():
            counts = evidence.setdefault(row.project_id, {"total": 0, "pending": 0})
            counts["total"] += 1
            counts["pending"] += int(row.status != 'verified')
    result = []
    for project in projects:
        version = None
        if project.id in finance_ids:
            version = db.query(ProjectVersion).filter_by(
                id=project.current_version_id, project_id=project.id).first()
            project_fields = serialize_project(project)
        else:
            project_fields = {key: getattr(project, key) for key in ('id', 'name', 'city', 'venue', 'schedule', 'status', 'artist_id', 'artist_name')}
        result.append({
            **project_fields, "version": serialize_version(version) if version else None,
            "risks": risks.get(project.id, []), "gates": gates.get(project.id, []),
            "evidence": evidence.get(project.id, {"total": 0, "pending": 0}),
        })
    return json_ok({"tenant_id": context.tenant.id, "projects": result, "personal": personal_summary(db, context)})


@router.get("/artist")
def artist_workspace(
    authorization: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    context = workspace_context(db, authorization, x_tenant_id, 'Artist')
    artist = db.get(Artist, context.user.artist_id) if context.user.artist_id else None
    projects = authorized_projects(db, context, db.query(Project).filter(
        Project.tenant_id == context.tenant.id, Project.artist_id == artist.id,
    ).order_by(Project.id.desc()).all()) if artist else []
    demand = (eligible_intents(db, context).filter(AudienceDemand.artist_id == artist.id,
              AudienceDemand.month >= current_month()).with_entities(AudienceDemand.city,
              AudienceDemand.month, func.count(func.distinct(AudienceDemand.user_id)))
              .group_by(AudienceDemand.city, AudienceDemand.month)
              .order_by(AudienceDemand.month,AudienceDemand.city).all()) if artist else []
    return json_ok({
        "city_signals": [{"city": city, "month": month, "people": count, "source": "本站观众想看登记"}
                         for city, month, count in demand],
        "tenant_id": context.tenant.id,
        "personal": personal_summary(db, context),
        "artist": {
            "id": artist.id, "name": artist.name, "tags": artist.tags,
            "fan_count": artist.fan_count, "heat_score": artist.heat_score,
            "profile": artist.profile or {}, "verification_status": "pending",
        } if artist else None,
        "projects": [{
            "id": p.id, "name": p.name, "city": p.city, "venue": p.venue,
            "schedule": p.schedule, "status": p.status, "artist_id": p.artist_id,
            "artist_name": p.artist_name,
        } for p in projects],
    })


@router.get("/admin")
def admin_workspace(authorization: Optional[str] = Header(default=None),
                    x_tenant_id: Optional[str] = Header(default=None), db: Session = Depends(get_db)):
    context = workspace_context(db, authorization, x_tenant_id, 'root')
    tid = context.tenant.id
    members = db.query(User).join(TenantMember, TenantMember.user_id == User.id).filter(TenantMember.tenant_id == tid).all()
    sources = db.query(DataSource).filter(DataSource.tenant_id == tid).order_by(DataSource.id.desc()).all()
    jobs = db.query(ExternalDataJob).filter(ExternalDataJob.tenant_id == tid).order_by(ExternalDataJob.id.desc()).all()
    return json_ok({
        "tenant_id": tid, "personal": personal_summary(db, context),
        "summary": {"users": len(members), "disabled_users": sum(u.status != 'active' for u in members),
                    "projects": db.query(Project).filter(Project.tenant_id == tid).count(),
                    "sources": len(sources), "quality_issues": db.query(DataQualityIssue).filter(
                        DataQualityIssue.tenant_id == tid, DataQualityIssue.status != 'resolved').count()},
        "sources": [{"id": s.id, "name": s.name, "source_kind": s.source_kind, "status": s.status} for s in sources],
        "jobs": [{"id": j.id, "purpose": j.purpose, "provider": j.provider, "status": j.status} for j in jobs],
    })


@router.get("/business")
def business_workspace(authorization: Optional[str] = Header(default=None),
                       x_tenant_id: Optional[str] = Header(default=None), db: Session = Depends(get_db)):
    context = workspace_context(db, authorization, x_tenant_id, 'Organizer')
    projects = project_reviews(db, workspace_projects(db, context))
    for project in projects:
        try:
            project_access(db, context, project["id"], duty="finance")
        except HTTPException:
            project["facts"] = []
            for risk in project["risks"]:
                risk.pop("mitigation")
            for gate in project["gates"]:
                gate.pop("required_evidence")
    return json_ok({"tenant_id": context.tenant.id, "projects": projects,
                    "personal": personal_summary(db, context)})


@router.get("/brand")
def brand_workspace(authorization: Optional[str] = Header(default=None),
                    x_tenant_id: Optional[str] = Header(default=None), db: Session = Depends(get_db)):
    context = workspace_context(db, authorization, x_tenant_id, 'Brand')
    projects = project_reviews(db, workspace_projects(db, context))
    by_id = {p["id"]: p for p in projects}
    for project in projects:
        project.pop("risks", None)
        project.pop("gates", None)
        project.pop("evidence", None)
        project["rights"] = []
    for row in db.query(CollaborationItem).filter(
        CollaborationItem.tenant_id == context.tenant.id, CollaborationItem.kind == "rights",
        CollaborationItem.project_id.in_(by_id), CollaborationItem.status.notin_(["draft", "withdrawn", "declined"]),
        or_(CollaborationItem.owner_id == context.user.id, CollaborationItem.recipient_id == context.user.id),
    ).order_by(CollaborationItem.id):
        try:
            item_access(db, context, row.id)
        except HTTPException:
            continue
        payload = row.payload or {}
        by_id[row.project_id]["rights"].append({"id": row.id, "title": row.title, "status": row.status,
            **{key: payload.get(key) for key in ("rights_type", "amount", "due_date", "checklist")}})
    artist_ids = {p["artist_id"] for p in projects if p["artist_id"]}
    artists = db.query(Artist).filter(Artist.id.in_(artist_ids)).all() if artist_ids else []
    discovery, interests = discovery_for_brand(db, context, projects)
    visible = {str(p["id"]) for p in [*projects, *discovery]}
    favorites = db.query(PersonalRecord).filter_by(tenant_id=context.tenant.id, user_id=context.user.id, type="favorite")
    return json_ok({"tenant_id": context.tenant.id, "projects": projects, "personal": personal_summary(db, context),
                    "discovery": discovery, "interests": interests,
                    "favorites": [{"project_id": int(row.payload["target_id"]), "revision": row.revision}
                                  for row in favorites if row.payload.get("target_type") == "project"
                                  and row.payload.get("target_id") in visible],
                    "artists": [{"id": a.id, "name": a.name, "tags": a.tags} for a in artists]})


@router.get("/brand/audience")
def brand_audience(month: str | None = Query(default=None, pattern=r"^[1-9]\d{3}-(0[1-9]|1[0-2])$"),
                   authorization: Optional[str] = Header(default=None), x_tenant_id: Optional[str] = Header(default=None),
                   db: Session = Depends(get_db)):
    ctx = workspace_context(db, authorization, x_tenant_id, 'Brand')
    month = month or current_month()
    rows = eligible_intents(db, ctx).filter(AudienceDemand.month == month)
    people = func.count(func.distinct(AudienceDemand.user_id))
    intents = func.count(AudienceDemand.id)
    total, count = rows.with_entities(people, intents).one()
    cities = rows.with_entities(AudienceDemand.city, people, intents).group_by(AudienceDemand.city).order_by(
        people.desc(), AudienceDemand.city).all()
    return json_ok({"month": month, "people": total, "intents": count,
                    "cities": [{"city": city, "people": n, "intents": i} for city, n, i in cities]})


@router.get("/government")
def government_workspace(authorization: Optional[str] = Header(default=None),
                         x_tenant_id: Optional[str] = Header(default=None), db: Session = Depends(get_db)):
    context = workspace_context(db, authorization, x_tenant_id, 'Government')
    venues = db.query(Venue).filter(Venue.tenant_id == context.tenant.id).all()
    projects = project_reviews(db, workspace_projects(db, context))
    for project in projects:
        project["facts"] = []
        for risk in project["risks"]:
            risk.pop("mitigation")
        for gate in project["gates"]:
            gate.pop("required_evidence")
    return json_ok({"tenant_id": context.tenant.id, "projects": projects,
                    "personal": personal_summary(db, context),
                    "venues": [{"id": v.id, "name": v.name, "city": v.city, "capacity": v.capacity,
                                "fire_safety_status": v.fire_safety_status, "source": v.source} for v in venues]})


@router.get("/audience")
def audience_workspace(authorization: Optional[str] = Header(default=None),
                       x_tenant_id: Optional[str] = Header(default=None), db: Session = Depends(get_db)):
    context = workspace_context(db, authorization, x_tenant_id, 'Audience')
    orders = db.query(Order).filter(Order.tenant_id == context.tenant.id, Order.user_id == context.user.id).order_by(Order.id.desc()).all()
    shows = db.query(Show).order_by(Show.id.desc()).all()
    by_id = {s.id: s for s in shows}
    return json_ok({"tenant_id": context.tenant.id, "personal": personal_summary(db, context),
                    "shows": [serialize_show(s, db) for s in shows],
                    "reservations": [{"id": o.id, "show_id": o.show_id, "status": o.status,
                                      "show": serialize_show(by_id[o.show_id], db) if o.show_id in by_id else None} for o in orders]})
