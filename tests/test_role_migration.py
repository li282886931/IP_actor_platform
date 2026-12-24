from datetime import datetime, timedelta

from app.database.role_migration import migrate_role_codes
from app.models import DataSource, Gate, MemberInvitation, ProjectGrant, TenantMember, User, UserGroup
from test_main import make_test_client, app_module


def test_migrate_roles_preserves_ids_grants_and_scope_across_restarts(monkeypatch):
    _, sessions = make_test_client(monkeypatch)
    try:
        with sessions() as db:
            user = db.query(User).filter_by(account="b_user").one()
            group = db.get(UserGroup, user.group_id)
            ids = user.id, group.id
            group.name = user.group_code = "B"
            member = db.query(TenantMember).filter_by(user_id=user.id).one()
            member.role = "B"
            grant = ProjectGrant(tenant_id=group.tenant_id, project_id=1, user_id=user.id,
                                 group_code="B", duties=["manage"])
            source = DataSource(tenant_id=group.tenant_id, name="迁移核对", connector_key="test",
                                source_kind="test", scope_config={"roles":["C","G","Brand"], "tag":"B"})
            gate = Gate(project_id=1, name="复核", owner_group="G")
            invite = MemberInvitation(tenant_id=group.tenant_id, invitee="guest", token="invitation",
                                      role="C", expires_at=datetime.now() + timedelta(days=1))
            db.add_all([grant, source, gate, invite])
            db.commit()
            for _ in range(2):
                migrate_role_codes(db)
                assert (user.id, user.group_id) == ids
                assert group.name == user.group_code == member.role == grant.group_code == "Organizer"
                assert grant.duties == ["manage"]
                assert gate.owner_group == "Government" and invite.role == "Audience"
                assert source.scope_config == {"roles":["Audience","Government","Brand"], "tag":"B"}
                assert db.query(UserGroup).filter_by(tenant_id=group.tenant_id, name="Organizer").count() == 1
    finally:
        app_module.app.dependency_overrides.clear()
