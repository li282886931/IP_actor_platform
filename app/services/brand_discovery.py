"""Discovery and interest are separate from access to collaboration records."""
from app.models import BrandDiscovery, BrandInterest, Project, ProjectGrant, TenantMember, User
from app.services.collaboration import fail, history, member, serialize


def _project(db, ctx, project_id, lock=False, missing="项目不存在"):
    query = db.query(Project).filter_by(id=project_id, tenant_id=ctx.tenant.id)
    row = (query.with_for_update().populate_existing() if lock else query).first()
    if not row:
        fail(404, missing)
    return row


def _can_manage(ctx, project):
    return ctx.user.group_code == "root" or (
        ctx.user.group_code == "Organizer" and project.created_by == ctx.user.id
    )


def _require_manager(ctx, project):
    if not _can_manage(ctx, project):
        fail(403, "仅空间管理员或项目发起主办方可管理品牌开放和合作意向")


def require_project_manager(db, ctx, project_id):
    if ctx.user.group_code not in {"root", "Organizer"}:
        fail(403, "缺少品牌合作管理权限")
    _require_manager(ctx, _project(db, ctx, project_id))


def _allows(discovery, user):
    return bool(discovery and user.group_code == "Brand" and (
        discovery.scope == "space" or
        (discovery.scope == "selected" and user.id in discovery.brand_user_ids)
    ))


def can_discover(db, ctx, project_id):
    return _allows(db.query(BrandDiscovery).filter_by(
        project_id=project_id, tenant_id=ctx.tenant.id,
    ).first(), ctx.user)


def discovery_for_brand(db, ctx, granted_projects):
    rows = db.query(BrandDiscovery, Project).join(Project, Project.id == BrandDiscovery.project_id).filter(
        BrandDiscovery.tenant_id == ctx.tenant.id, Project.tenant_id == ctx.tenant.id,
        BrandDiscovery.scope != "closed",
    ).order_by(Project.id.desc()).all()
    candidates = [{
        "id": project.id, "name": project.name, "city": project.city,
        "schedule": project.schedule, "rights_types": listing.rights_types,
    } for listing, project in rows if _allows(listing, ctx.user)]
    names = {p["id"]: p["name"] for p in [*candidates, *granted_projects]}
    interests = [{
        "id": row.id, "project_id": row.project_id, "project_name": names.get(row.project_id),
        "status": row.status, "note": row.note, "review_note": row.review_note,
    } for row in db.query(BrandInterest).filter_by(
        tenant_id=ctx.tenant.id, brand_user_id=ctx.user.id,
    ).order_by(BrandInterest.id.desc())]
    return candidates, interests


def management(db, ctx):
    if ctx.user.group_code not in {"root", "Organizer"}:
        fail(403, "缺少品牌合作管理权限")
    projects = db.query(Project).filter_by(tenant_id=ctx.tenant.id)
    if ctx.user.group_code == "Organizer":
        projects = projects.filter_by(created_by=ctx.user.id)
    projects = projects.order_by(Project.id.desc()).all()
    names = {p.id: p.name for p in projects}
    listings = {r.project_id: serialize(r) for r in db.query(BrandDiscovery).filter(
        BrandDiscovery.tenant_id == ctx.tenant.id, BrandDiscovery.project_id.in_(names),
    )}
    brands = db.query(User).join(TenantMember, TenantMember.user_id == User.id).filter(
        TenantMember.tenant_id == ctx.tenant.id, User.status == "active", User.group_code == "Brand",
    ).order_by(User.id).all()
    brand_names = {u.id: u.name for u in brands}
    interests = [{**serialize(r), "project_name": names[r.project_id], "brand_name": brand_names.get(r.brand_user_id)}
                 for r in db.query(BrandInterest).filter(
                     BrandInterest.tenant_id == ctx.tenant.id, BrandInterest.project_id.in_(names),
                 ).order_by(BrandInterest.id.desc())]
    return {
        "projects": [{"id": p.id, "name": p.name, "city": p.city, "schedule": p.schedule,
                      "listing": listings.get(p.id)} for p in projects],
        "brands": [{"id": uid, "name": name} for uid, name in brand_names.items()],
        "interests": interests,
    }


def configure(db, ctx, project_id, body):
    project = _project(db, ctx, project_id, lock=True)
    _require_manager(ctx, project)
    row = db.query(BrandDiscovery).filter_by(project_id=project.id, tenant_id=ctx.tenant.id).with_for_update().first()
    if (row.revision if row else None) != body.revision:
        fail(409, "开放设置已变化，请刷新后修改")
    for uid in set(body.brand_user_ids):
        if member(db, ctx, uid).group_code != "Brand":
            fail(422, "仅可向当前空间的品牌账号开放")
    before = serialize(row) if row else {}
    if not row:
        row = BrandDiscovery(project_id=project.id, tenant_id=ctx.tenant.id)
        db.add(row)
    row.scope = body.scope
    row.brand_user_ids = sorted(set(body.brand_user_ids))
    row.rights_types = list(dict.fromkeys(body.rights_types)) if body.scope != "closed" else []
    db.flush()
    result = serialize(row)
    history(db, ctx, "brand_discovery", project.id, "configure", before, result)
    return result


def submit(db, ctx, body):
    if ctx.user.group_code != "Brand":
        fail(403, "仅品牌方可提交合作意向")
    unavailable = "项目未向当前账号开放"
    project = _project(db, ctx, body.project_id, lock=True, missing=unavailable)
    listing = db.query(BrandDiscovery).filter_by(project_id=project.id, tenant_id=ctx.tenant.id).with_for_update().first()
    if not _allows(listing, ctx.user):
        fail(404, unavailable)
    grant = db.query(ProjectGrant).filter_by(
        project_id=project.id, tenant_id=ctx.tenant.id, user_id=ctx.user.id, group_code="Brand", status="active",
    ).with_for_update().first()
    if grant and "collaborate" in grant.duties:
        fail(409, "已开通项目协作，请直接填写合作需求")
    row = db.query(BrandInterest).filter_by(
        project_id=project.id, tenant_id=ctx.tenant.id, brand_user_id=ctx.user.id,
    ).with_for_update().first()
    if row and row.status == "pending":
        fail(409, "该项目已有待审核的合作意向")
    before = serialize(row) if row else {}
    if not row:
        row = BrandInterest(project_id=project.id, tenant_id=ctx.tenant.id, brand_user_id=ctx.user.id)
        db.add(row)
    row.note, row.status, row.review_note = body.note, "pending", ""
    db.flush()
    result = serialize(row)
    history(db, ctx, "brand_interest", row.id, "submit", before, result)
    return result


def review_scope(db, ctx, interest_id, lock=False):
    if ctx.user.group_code not in {"root", "Organizer"}:
        fail(403, "缺少品牌合作管理权限")
    query = db.query(BrandInterest.project_id).join(Project, Project.id == BrandInterest.project_id).filter(
        BrandInterest.id == interest_id, BrandInterest.tenant_id == ctx.tenant.id, Project.tenant_id == ctx.tenant.id,
    )
    if ctx.user.group_code == "Organizer":
        query = query.filter(Project.created_by == ctx.user.id)
    scope = query.first()
    if not scope:
        fail(404, "合作意向不存在")
    project = _project(db, ctx, scope.project_id, lock=lock)
    _require_manager(ctx, project)
    return project


def review(db, ctx, interest_id, body):
    project = review_scope(db, ctx, interest_id, lock=True)
    row = db.query(BrandInterest).filter_by(
        id=interest_id, tenant_id=ctx.tenant.id, project_id=project.id,
    ).with_for_update().populate_existing().first()
    if not row or row.revision != body.revision or row.status != "pending":
        fail(409, "意向状态已变化，请刷新后再处理")
    before = serialize(row)
    if body.decision == "approve":
        brand = member(db, ctx, row.brand_user_id)
        listing = db.query(BrandDiscovery).filter_by(project_id=project.id, tenant_id=ctx.tenant.id).with_for_update().first()
        if not _allows(listing, brand):
            fail(409, "项目已不向该品牌开放，请核对开放范围")
        grant = db.query(ProjectGrant).filter_by(
            project_id=project.id, tenant_id=ctx.tenant.id, user_id=brand.id,
        ).with_for_update().first()
        previous = serialize(grant) if grant else {}
        if not grant:
            grant = ProjectGrant(project_id=project.id, tenant_id=ctx.tenant.id, user_id=brand.id)
            db.add(grant)
        grant.group_code, grant.status, grant.duties = "Brand", "active", ["collaborate"]
        db.flush()
        history(db, ctx, "grant", grant.id, "grant", previous, serialize(grant))
    row.status, row.review_note = ("approved" if body.decision == "approve" else "declined"), body.note
    db.flush()
    result = serialize(row)
    history(db, ctx, "brand_interest", row.id, body.decision, before, result)
    return result
