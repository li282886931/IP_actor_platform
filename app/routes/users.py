from app.core.responses import json_ok
from app.database import get_db
from app.models import Tenant
from app.models import User
from app.models import UserGroup
from app.models import AIGeneration, TenantMember, Artist, Order
from app.schemas import UserCreateIn
from app.schemas import UserUpdateIn
from app.services import GROUPS
from app.services import create_session_token
from app.services import get_or_create_default_context
from app.services import hash_password
from app.services import resolve_request_context
from app.services import serialize_user
from app.services.auth import DEFAULT_USERS, normalize_profile_name
from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Header
from sqlalchemy.orm import Session
from typing import Optional


router = APIRouter()

# Built-in role fixtures and accounts used by local browser acceptance checks.
MANAGEMENT_HIDDEN_ACCOUNTS = {
    item['account'] for item in DEFAULT_USERS if item['account'] != 'root'
} | {'local_ui_host', 'b_other', 'c_other'}

def serialize_managed_user(user):
    return {**serialize_user(user), 'name': normalize_profile_name(user.name)}

def validate_artist_binding(db, group_code, artist_id):
    if artist_id is None:
        return
    if group_code != 'Artist':
        raise HTTPException(status_code=400, detail='Only artist accounts can bind an artist')
    if not db.get(Artist, artist_id):
        raise HTTPException(status_code=400, detail='Artist not found')

def require_binding_admin(db, authorization, tenant_header=None):
    context = resolve_request_context(db, authorization=authorization or '', tenant_header=tenant_header)
    if context.user.group_code != 'root':
        raise HTTPException(status_code=403, detail='Only administrators can manage artist bindings')
    return context


@router.get('/user-groups')
def list_user_groups(db: Session = Depends(get_db)):
    get_or_create_default_context(db)
    return json_ok([
        {"code": group["code"], "name": group["name"], "role": group["role"]}
        for group in GROUPS
    ])

@router.get('/users')
def list_users(db: Session = Depends(get_db), include_inactive: bool = False,
               authorization: Optional[str] = Header(default=None),
               x_tenant_id: Optional[str] = Header(default=None)):
    if include_inactive:
        ctx = resolve_request_context(db, authorization=authorization or '', tenant_header=x_tenant_id)
        if ctx.user.group_code != 'root':
            raise HTTPException(status_code=403, detail='Administrator access required')
        users = db.query(User).filter(User.account.notin_(MANAGEMENT_HIDDEN_ACCOUNTS)).order_by(User.id)
        return json_ok([serialize_managed_user(user) for user in users])
    get_or_create_default_context(db)
    users = db.query(User).filter(User.status == 'active').order_by(User.id.asc()).all()
    return json_ok([serialize_user(user) for user in users])

@router.post('/users')
def create_user(payload: UserCreateIn, db: Session = Depends(get_db), authorization: Optional[str] = Header(default=None),
                x_tenant_id: Optional[str] = Header(default=None)):
    if payload.group_code not in {group["code"] for group in GROUPS}:
        raise HTTPException(status_code=400, detail='Invalid user group')
    admin_context = None
    if payload.group_code in {'Artist', 'root'} or payload.artist_id is not None:
        admin_context = require_binding_admin(db, authorization, x_tenant_id)
    tenant = admin_context.tenant if admin_context else get_or_create_default_context(db)[0]
    validate_artist_binding(db, payload.group_code, payload.artist_id)
    existing = db.query(User).filter(User.account == payload.account).first()
    if existing:
        raise HTTPException(status_code=409, detail='User already exists')
    user = User(
        account=payload.account,
        name=payload.name,
        phone=payload.phone or '',
        password_hash=hash_password(payload.password),
        group_code=payload.group_code,
        artist_id=payload.artist_id,
        status='active',
    )
    group = db.query(UserGroup).filter(UserGroup.tenant_id == tenant.id, UserGroup.name == payload.group_code).first()
    if group:
        user.group_id = group.id
    db.add(user)
    if payload.group_code == 'Artist':
        db.flush()
        db.add(TenantMember(tenant_id=tenant.id, user_id=user.id, role='Artist'))
    db.commit()
    db.refresh(user)
    return json_ok(serialize_managed_user(user))

@router.patch('/users/{user_id}')
def update_user(user_id: int, payload: UserUpdateIn, db: Session = Depends(get_db),
                authorization: Optional[str] = Header(default=None), x_tenant_id: Optional[str] = Header(default=None)):
    ctx = resolve_request_context(db, authorization=authorization or '', tenant_header=x_tenant_id)
    if ctx.user.group_code != 'root':
        raise HTTPException(status_code=403, detail='Administrator access required')
    tenant = ctx.tenant
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail='User not found')
    next_group = payload.group_code if payload.group_code is not None else user.group_code
    if payload.password is not None and (not payload.password.strip() or not 8 <= len(payload.password) <= 128):
        raise HTTPException(status_code=422, detail='密码须为 8–128 个字符，且不能全为空白')
    if payload.status is not None:
        if payload.status != 'active' and (user.account == 'root' or user.group_code == 'root' or user.id == ctx.user.id):
            raise HTTPException(status_code=400, detail='Administrator account cannot be disabled')
    if 'artist_id' in payload.model_fields_set:
        validate_artist_binding(db, next_group, payload.artist_id)
        user.artist_id = payload.artist_id
    if next_group != 'Artist':
        user.artist_id = None
    if payload.group_code is not None:
        if payload.group_code not in {group["code"] for group in GROUPS}:
            raise HTTPException(status_code=400, detail='Invalid user group')
        group = db.query(UserGroup).filter(UserGroup.tenant_id == tenant.id, UserGroup.name == payload.group_code).first()
        if group:
            user.group_id = group.id
        user.group_code = payload.group_code
    if payload.name is not None:
        user.name = payload.name
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.password:
        user.password_hash = hash_password(payload.password)
    if payload.status is not None:
        user.status = payload.status
    db.commit()
    db.refresh(user)
    return json_ok(serialize_managed_user(user))

@router.delete('/users/{user_id}')
def delete_user(user_id: int, db: Session = Depends(get_db)):
    get_or_create_default_context(db)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail='User not found')
    if user.account == 'root':
        raise HTTPException(status_code=400, detail='Root user cannot be deleted')
    db.query(AIGeneration).filter(AIGeneration.user_id == user.id).update(
        {AIGeneration.user_id: None}, synchronize_session=False,
    )
    db.query(TenantMember).filter(TenantMember.user_id == user.id).delete(synchronize_session=False)
    db.query(Order).filter(Order.user_id == user.id).update({Order.user_id: None}, synchronize_session=False)
    db.delete(user)
    db.commit()
    return json_ok({"deleted": True})

@router.get('/tenants')
def list_tenants(db: Session = Depends(get_db)):
    get_or_create_default_context(db)
    tenants = db.query(Tenant).order_by(Tenant.id.asc()).all()
    return json_ok([{"id": tenant.id, "name": tenant.name, "status": tenant.status} for tenant in tenants])

@router.post('/tenants/switch')
def switch_tenant(
    tenant_id: int,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    request_context = resolve_request_context(
        db,
        authorization=authorization or '',
        tenant_header=str(tenant_id),
    )
    tenant = request_context.tenant
    return json_ok({
        "token": create_session_token(request_context.user.id, tenant.id),
        "current_tenant": {"id": tenant.id, "name": tenant.name, "status": tenant.status},
    })
