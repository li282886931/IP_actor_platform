from app.models import Project, ProjectGrant, Tenant, TenantMember, User
from app.services.auth import create_session_token
from test_collaboration import collaboration


def data(response):
    assert response.status_code == 200, response.text
    return response.json()["data"]


def test_discovery_interest_and_formal_collaboration_are_separate(collaboration):
    client, sessions, identities, project, _, post, get, _ = collaboration
    brand = "brand_user"
    brand_id = identities[brand][1]["user"]["id"]
    organizer_id = identities["b_user"][1]["user"]["id"]
    headers = identities[brand][0]
    workspace = lambda: data(client.get("/workspaces/brand", headers=headers))
    with sessions() as db:
        p = db.get(Project, project)
        p.artist_name, p.artist_fee, p.schedule = "内部艺人字段", 12345, "2027-01-02"
        other_brand = User(name="另一个品牌", group_code="Brand")
        db.add(other_brand)
        db.flush()
        db.add(TenantMember(tenant_id=p.tenant_id, user_id=other_brand.id))
        outsider = Tenant(name="外部空间")
        db.add(outsider)
        db.flush()
        db.add(TenantMember(tenant_id=outsider.id, user_id=other_brand.id))
        db.commit()
        peer = {"Authorization": "Bearer " + create_session_token(other_brand.id, p.tenant_id)}
        external = {"Authorization": "Bearer " + create_session_token(other_brand.id, outsider.id)}

    configure = f"/brand-discovery/{project}"
    intent = {"project_id": project, "note": "希望联合推广", "request_key": "intent-first"}
    assert workspace()["projects"] == workspace()["discovery"] == []
    assert post(brand, "/brand-interests", intent).status_code == 404
    assert get(brand, "/brand-discovery").status_code == 403
    assert post(brand, configure, {"scope": "space", "request_key": "brand-cannot-configure"}).status_code == 403
    assert client.post("/collaboration" + configure, headers=external, json={"scope": "space", "request_key": "wrong-tenant"}).status_code == 403
    absent = client.post("/collaboration/brand-interests", headers=external, json=intent)
    assert absent.status_code == 404 and absent.json() == post(brand, "/brand-interests", intent).json()
    listing = data(post("b_user", configure, {"scope": "selected", "brand_user_ids": [brand_id],
                                                "rights_types": ["内容"], "request_key": "open"}))
    assert workspace()["discovery"] == [{"id": project, "name": "协作项目", "city": "北京",
                                          "schedule": "2027-01-02", "rights_types": ["内容"]}]
    assert data(client.get("/workspaces/brand", headers=peer))["discovery"] == []
    assert data(client.get("/workspaces/brand", headers=external))["discovery"] == []
    assert client.post("/collaboration/brand-interests", headers=peer, json=intent).status_code == 404
    assert get(brand).json()["data"]["projects"] == workspace()["projects"] == []
    assert data(client.get("/decision/workspace", headers=headers))["projects"] == []
    favorite = {"type": "favorite", "record_key": f"project:{project}",
                "payload": {"target_type": "project", "target_id": str(project)}, "request_key": "favorite"}
    assert post(brand, "/personal", favorite).status_code == 200
    assert workspace()["favorites"][0]["project_id"] == project
    demand = {"kind": "brand_demand", "project_id": project, "recipient_id": organizer_id,
              "title": "提交正式需求", "payload": {"goal": "曝光", "city": "北京", "audience": "观众", "resources": "内容"},
              "request_key": "formal"}
    assert post(brand, "/items", demand).status_code == 403

    pending = data(post(brand, "/brand-interests", intent))
    assert data(post(brand, "/brand-interests", intent)) == pending
    assert post(brand, "/brand-interests", {**intent, "request_key": "duplicate"}).status_code == 409
    assert workspace()["projects"] == []
    assert workspace()["interests"][0]["status"] == "pending"
    assert data(client.get("/workspaces/brand", headers=peer))["interests"] == []
    assert data(get("b_user", "/brand-discovery"))["interests"][0]["id"] == pending["id"]
    review = f'/brand-interests/{pending["id"]}/review'
    approve = {"decision": "approve", "revision": pending["revision"], "request_key": "approve"}
    assert post(brand, review, approve).status_code == 403
    assert post("b_user", review, {**approve, "revision": 99, "request_key": "stale"}).status_code == 409
    assert data(post("b_user", review, approve))["status"] == "approved"
    assert data(post("b_user", review, approve))["status"] == "approved"
    assert workspace()["projects"][0]["id"] == project
    assert post(brand, "/items", demand).status_code == 200
    with sessions() as db:
        peer_id = db.query(User.id).filter_by(name="另一个品牌").scalar()
    data(post("root", "/grants", {"project_id": project, "user_id": peer_id,
                                 "duties": ["collaborate"], "request_key": "peer-formal-grant"}))
    right = data(post("b_user", "/items", {"kind": "rights", "project_id": project, "recipient_id": brand_id,
        "title": "单独报价", "payload": {"deliverables": "内容露出", "due_date": "2027-01-02",
        "acceptance": "签收", "amount": 5000, "rights_type": "内容"}, "request_key": "right"}))
    data(post("b_user", f'/items/{right["id"]}/actions',
              {"action": "share", "revision": right["revision"], "request_key": "share-right"}))
    assert workspace()["projects"][0]["rights"][0]["amount"] == 5000
    assert data(client.get("/workspaces/brand", headers=peer))["projects"][0]["rights"] == []
    with sessions() as db:
        grant = db.query(ProjectGrant).filter_by(project_id=project, user_id=brand_id).one()
        assert grant.duties == ["collaborate"]
        grant_id, grant_revision = grant.id, grant.revision

    data(post("root", configure, {"scope": "closed", "revision": listing["revision"], "request_key": "close"}))
    assert workspace()["discovery"] == []
    assert workspace()["projects"][0]["id"] == project
    data(post("root", f"/grants/{grant_id}/revoke", {"revision": grant_revision, "request_key": "revoke"}))
    assert workspace()["projects"] == workspace()["favorites"] == []
    assert workspace()["interests"][0]["project_name"] is None


def test_closed_candidate_cannot_be_approved_and_decline_creates_no_grant(collaboration):
    _, _, identities, project, _, post, _, _ = collaboration
    brand_id = identities["brand_user"][1]["user"]["id"]
    path = f"/brand-discovery/{project}"
    assert post("root", path, {"scope": "selected", "brand_user_ids": [identities["g_user"][1]["user"]["id"]],
                               "request_key": "wrong-role"}).status_code == 422
    config = data(post("root", path, {"scope": "space", "request_key": "open"}))
    intent = data(post("brand_user", "/brand-interests", {"project_id": project, "note": "合作咨询", "request_key": "submit"}))
    assert post("root", path, {"scope": "closed", "request_key": "missing-revision"}).status_code == 409
    data(post("root", path, {"scope": "closed", "revision": config["revision"], "request_key": "close"}))
    review = f'/brand-interests/{intent["id"]}/review'
    assert post("root", review, {"decision": "approve", "revision": intent["revision"], "request_key": "approve"}).status_code == 409
    declined = data(post("root", review, {"decision": "decline", "revision": intent["revision"],
                                           "note": "项目暂不开放", "request_key": "decline"}))
    assert declined["brand_user_id"] == brand_id and declined["status"] == "declined"
