import pytest

from app.models import DataSource, DecisionReport, DecisionRuleVersion, Evidence, Gate, Order, Project, ProjectGrant, Risk, Show, ShowProjectBinding, Task, Tenant
from test_collaboration import collaboration


def data(response):
    assert response.status_code == 200, response.text
    return response.json()["data"]


@pytest.mark.parametrize("account,workspace", [
    ("b_user", "business"),
    ("investor_user", "investor"),
    ("g_user", "government"),
    ("artist_user", "artist"),
])
def test_workspace_and_direct_reads_obey_project_grants(collaboration, account, workspace):
    client, sessions, identities, pid, _, _, _, _ = collaboration
    headers, identity = identities[account]
    uid, tid = identity["user"]["id"], identity["current_tenant"]["id"]
    with sessions() as db:
        base = db.get(Project, pid)
        project = Project(tenant_id=tid, name="委托项目", artist_id=base.artist_id, artist_fee=87654)
        db.add(project)
        db.flush()
        project_id = project.id
        db.add_all([
            Task(project_id=project_id, assignee_id=uid, title="外部待办"),
            Risk(project_id=project_id, title="档期风险", mitigation="内部商务预案"),
            Gate(project_id=project_id, name="合规关卡", required_evidence="内部合同要求"),
            Evidence(project_id=project_id, name="内部报价文件", file_url="private"),
        ])
        db.commit()

    def dashboard():
        return data(client.get(f"/workspaces/{workspace}", headers=headers))

    def direct():
        return client.get(f"/projects/{project_id}", headers=headers)

    assert project_id not in [p["id"] for p in dashboard()["projects"]]
    assert "外部待办" not in str(dashboard()["personal"]["tasks"])
    assert direct().status_code == 403
    with sessions() as db:
        db.add(ProjectGrant(tenant_id=tid, project_id=project_id, user_id=uid,
                            group_code=identity["user"]["group_code"], duties=["collaborate"]))
        db.commit()
    row = next(p for p in dashboard()["projects"] if p["id"] == project_id)
    assert "内部商务预案" not in str(row) and "内部合同要求" not in str(row)
    assert "外部待办" in str(dashboard()["personal"]["tasks"])
    detail = data(direct())
    assert detail["name"] == "委托项目" and "artist_fee" not in detail and detail["current_version"] is None
    assert client.get(f"/projects/{project_id}/versions", headers=headers).status_code == 403
    decision = data(client.get("/decision/workspace", headers=headers))
    row = next(p for p in decision["projects"] if p["id"] == project_id)
    assert row["evidences"] == row["reports"] == [] and row["actuals"] is None
    assert "内部商务预案" not in str(row)
    assert client.post(f"/projects/{project_id}/versions", headers=headers,
                       json={"name": "未经授权的修改"}).status_code == 403
    assert client.get("/tasks", params={"project_id": project_id}, headers=headers).status_code == 403
    assert client.post("/tasks", headers=headers, json={"project_id": project_id, "title": "未授权"}).status_code == 403
    assert client.get("/risks", params={"project_id": project_id}, headers=headers).status_code == 403
    assert client.get("/gates", params={"project_id": project_id}, headers=headers).status_code == 403
    assert client.post(f"/projects/{project_id}/feasibility-report", headers=headers, json={}).status_code == 403
    with sessions() as db:
        authorized = db.query(ProjectGrant).filter_by(project_id=project_id, user_id=uid).one()
        if account == "artist_user":
            db.get(Project, project_id).artist_id = None
        else:
            authorized.status = "revoked"
        db.commit()
    assert direct().status_code == 403
    assert project_id not in [p["id"] for p in dashboard()["projects"]]
    assert "外部待办" not in str(dashboard()["personal"]["tasks"])


def test_finance_access_is_read_only_for_investor_and_checks_report_sources(collaboration):
    client, sessions, identities, pid, _, _, _, grant = collaboration
    investor, _ = identities["investor_user"]
    host, identity = identities["b_user"]
    tid, uid = identity["current_tenant"]["id"], identity["user"]["id"]
    assert grant("investor_user").status_code == 200
    with sessions() as db:
        rule = DecisionRuleVersion(tenant_id=tid, version_no=1, name="复核规则", config={}, source="manual", created_by=uid)
        source = DataSource(tenant_id=tid, name="仅主办方来源", source_kind="api", connector_key="api",
                            scope_config={"roles": ["Organizer"]})
        db.add_all([rule, source])
        db.flush()
        report = DecisionReport(tenant_id=tid, project_id=pid, rule_version_id=rule.id,
                                fingerprint="host-only", created_by=uid, rule_snapshot={"thresholds": {}},
                                inputs={"connected_data": {"project_id": pid, "sources": [{"source_id": source.id}]}},
                                result={"private": "未开放来源的结果"})
        db.add(report)
        db.commit()
        report_id = report.id

    assert "artist_fee" in data(client.get(f"/projects/{pid}", headers=investor))
    assert data(client.get(f"/projects/{pid}/versions", headers=investor))
    assert client.post("/finance/calculate", headers=investor, json={"project_id": pid}).status_code == 403
    assert client.post(f"/projects/{pid}/reference-decision-report", headers=investor).status_code == 403
    assert client.get(f"/projects/{pid}/report", headers=investor).status_code == 403
    for headers, expected in [(investor, []), (host, [report_id])]:
        project = next(p for p in data(client.get("/decision/workspace", headers=headers))["projects"] if p["id"] == pid)
        assert [r["id"] for r in project["reports"]] == expected


def test_audience_and_admin_cannot_use_business_project_endpoints(collaboration):
    client, _, identities, pid, _, _, _, grant = collaboration
    assert grant("root").status_code == 200
    for headers, status in [({}, 401), (identities["root"][0], 403), (identities["c_user"][0], 403)]:
        assert client.get("/projects", headers=headers).status_code == status
        assert client.get(f"/projects/{pid}", headers=headers).status_code == status
        assert client.post("/projects", headers=headers, json={"name": "不应创建"}).status_code == status
        assert client.post("/finance/show-calculation", headers=headers, json={"project_id": pid}).status_code == status
        assert client.get("/ticketing/summary", headers=headers).status_code == status
        assert client.get("/analytics/dashboard", headers=headers).status_code == status
        assert client.get("/reports/files/1", headers=headers).status_code == status


def test_organizer_ticketing_aggregates_only_managed_shows_in_current_space(collaboration):
    client, sessions, identities, pid, _, _, _, _ = collaboration
    host, identity = identities["b_user"]
    tid = identity["current_tenant"]["id"]
    with sessions() as db:
        other = Tenant(name="其他空间")
        unowned = Project(tenant_id=tid, name="未授权项目")
        db.add_all([other, unowned])
        db.flush()
        managed, unmanaged = db.query(Show).limit(2).all()
        db.add_all([
            ShowProjectBinding(tenant_id=tid, project_id=pid, show_id=managed.id),
            ShowProjectBinding(tenant_id=tid, project_id=unowned.id, show_id=unmanaged.id),
            Order(tenant_id=tid, show_id=managed.id, name="本空间观众", phone="13800000000"),
            Order(tenant_id=other.id, show_id=managed.id, name="其他空间观众", phone="13900000000"),
            Order(tenant_id=tid, show_id=unmanaged.id, name="未授权场次观众", phone="13700000000"),
        ])
        db.commit()
        managed_id = managed.id
    ticketing = data(client.get("/ticketing/summary", headers=host))
    assert [(s["id"], s["reservation_count"]) for s in ticketing["shows"]] == [(managed_id, 1)]
    assert ticketing["orders"] == []
    dashboard = data(client.get("/analytics/dashboard", headers=host))["summary"]
    assert dashboard["active_projects"] == 1 and dashboard["reservations"] == 1
