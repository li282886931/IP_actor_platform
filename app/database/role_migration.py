"""Upgrade persisted role identifiers before default groups are seeded."""
from sqlalchemy import inspect, text, update
from sqlalchemy.orm import load_only

from app.models import DataSource, Gate, MemberInvitation, ProjectGrant, TenantMember, User, UserGroup

LEGACY_ROLES = {"B": "Organizer", "G": "Government", "C": "Audience"}


def migrate_role_codes(db):
    # Never merge groups with potentially different permissions.
    for old, new in LEGACY_ROLES.items():
        legacy_tenants = db.query(UserGroup.tenant_id).filter(UserGroup.name == old)
        if db.query(UserGroup.id).filter(UserGroup.tenant_id.in_(legacy_tenants),
                                         UserGroup.name == new).first():
            raise ValueError(f"同一空间同时存在 {old} 和 {new} 用户组，请先核对权限")
    for old, new in LEGACY_ROLES.items():
        for column in (UserGroup.name, User.group_code, ProjectGrant.group_code,
                       TenantMember.role, MemberInvitation.role, Gate.owner_group):
            db.execute(update(column.class_).where(column == old).values({column: new}))

    for source in db.query(DataSource).options(load_only(DataSource.scope_config)).yield_per(200):
        scope = source.scope_config
        if not isinstance(scope, dict) or not isinstance(scope.get("roles"), list):
            continue
        roles = [LEGACY_ROLES.get(r, r) if isinstance(r, str) else r for r in scope["roles"]]
        if roles != scope["roles"]:
            source.scope_config = {**scope, "roles": roles}
    db.commit()


def migrate_mysql_role_default(engine):
    if engine.dialect.name not in {"mysql", "mariadb"}:
        return
    column = next(c for c in inspect(engine).get_columns("users") if c["name"] == "group_code")
    if str(column["default"]).strip("'") == "B":
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE users ALTER COLUMN group_code SET DEFAULT 'Organizer'"))
