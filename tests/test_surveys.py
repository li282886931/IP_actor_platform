import copy

import pytest
from test_collaboration import collaboration


def config(**updates):
    return {
        "title": "演出偏好调查", "phone_mode": "self", "phone_limit": 1,
        "questions": [{"id": "q1", "type": "single", "title": "偏好",
                       "required": True, "options": [{"id": "a", "label": "摇滚"},
                                                     {"id": "b", "label": "民谣"}]}],
        **updates,
    }


def create(client, ids, **updates):
    response = client.post("/surveys", headers=ids["b_user"][0], json=config(**updates))
    assert response.status_code == 200, response.text
    return response.json()["data"]


def publish(client, ids, row):
    response = client.post(f'/surveys/{row["id"]}/publish', headers=ids["b_user"][0],
                           json={"revision": row["revision"]})
    assert response.status_code == 200, response.text
    return response.json()["data"]


def test_owner_access_and_immutable_snapshot(collaboration):
    client, _, ids, *_ = collaboration
    assert client.get("/surveys").status_code == 401
    for account in ("root", "c_user", "brand_user"):
        assert client.post("/surveys", headers=ids[account][0], json=config()).status_code == 403
    row = create(client, ids)
    assert row["status"] == "draft"
    assert row["published_version"] is None
    row = publish(client, ids, row)
    token = row["public_token"]
    before = client.get(f"/public/surveys/{token}").json()["data"]
    changed = copy.deepcopy(row["draft_config"])
    changed["questions"][0]["title"] = "更新题目"
    edit = client.patch(f'/surveys/{row["id"]}', headers=ids["b_user"][0],
                        json={"revision": row["revision"], "config": changed})
    assert edit.status_code == 200, edit.text
    assert client.get(f"/public/surveys/{token}").json()["data"]["questions"] == before["questions"]
    assert client.patch(f'/surveys/{row["id"]}', headers=ids["b_user"][0],
                        json={"revision": row["revision"], "config": changed}).status_code == 409
    for account in ("root", "c_user", "brand_user"):
        assert client.get(f'/surveys/{row["id"]}', headers=ids[account][0]).status_code == 403
    updated = publish(client, ids, edit.json()["data"])
    assert updated["published_version"] == 2
    assert client.get(f"/public/surveys/{token}").json()["data"]["questions"][0]["title"] == "更新题目"


def test_fixed_limits_and_state_machine(collaboration):
    client, _, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids))
    changed = {**row["draft_config"], "phone_limit": 2}
    assert client.patch(f'/surveys/{row["id"]}', headers=ids["b_user"][0],
                        json={"revision": row["revision"], "config": changed}).status_code == 409
    for action, state in (("pause", "paused"), ("resume", "open"), ("close", "closed"),
                          ("archive", "archived")):
        response = client.post(f'/surveys/{row["id"]}/state', headers=ids["b_user"][0],
                               json={"revision": row["revision"], "action": action})
        assert response.status_code == 200, response.text
        row = response.json()["data"]
        assert client.get(f'/public/surveys/{row["public_token"]}').json()["data"]["collection_state"] == state
    assert client.post(f'/surveys/{row["id"]}/state', headers=ids["b_user"][0],
                       json={"revision": row["revision"], "action": "resume"}).status_code == 409
    copied = client.post(f'/surveys/{row["id"]}/copy', headers=ids["b_user"][0]).json()["data"]
    assert copied["status"] == "draft"
    assert copied["public_token"] != row["public_token"]


@pytest.mark.parametrize("question", [
    {"id": "q", "type": "invalid", "title": "x"},
    {"id": "q", "type": "single", "title": "x", "options": [{"id": "a", "label": "a"}]},
    {"id": "q", "type": "number", "title": "x", "min_value": 3, "max_value": 1},
    {"id": "q", "type": "multiple", "title": "x", "min_select": 3, "max_select": 1,
     "options": [{"id": "a", "label": "a"}, {"id": "b", "label": "b"}]},
])
def test_invalid_questions_rejected(collaboration, question):
    client, _, ids, *_ = collaboration
    assert client.post("/surveys", headers=ids["b_user"][0],
                       json=config(questions=[question])).status_code == 422


def test_publish_requires_questions_and_sms_configuration(collaboration, monkeypatch):
    client, _, ids, *_ = collaboration
    row = create(client, ids, questions=[])
    assert client.post(f'/surveys/{row["id"]}/publish', headers=ids["b_user"][0],
                       json={"revision": row["revision"]}).status_code == 422
    monkeypatch.delenv("SURVEY_SMS_ACCESS_KEY_ID", raising=False)
    row = create(client, ids, phone_mode="sms")
    assert client.post(f'/surveys/{row["id"]}/publish', headers=ids["b_user"][0],
                       json={"revision": row["revision"]}).status_code == 503


def test_other_owner_and_other_tenant_cannot_read(collaboration):
    client, sessions, ids, *_ = collaboration
    from app.models import User, Tenant, TenantMember
    row = create(client, ids)
    with sessions() as db:
        other = db.query(User).filter_by(account="brand_user").one()
        other.group_code = "Organizer"
        tenant = Tenant(name="其他空间", status="active")
        db.add(tenant)
        db.flush()
        db.add(TenantMember(tenant_id=tenant.id, user_id=ids["b_user"][1]["user"]["id"]))
        db.commit()
        tenant_id = tenant.id
    assert client.get(f'/surveys/{row["id"]}', headers=ids["brand_user"][0]).status_code == 404
    assert client.get(f'/surveys/{row["id"]}', headers={**ids["b_user"][0],
                      "X-Tenant-Id": str(tenant_id)}).status_code == 404


def test_management_timestamps_include_utc_offset(collaboration):
    from datetime import datetime
    client, _, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids))
    for value in (row["created_at"], row["updated_at"], row["versions"][0]["published_at"]):
        assert datetime.fromisoformat(value).utcoffset() is not None


def test_invalid_survey_request_returns_displayable_chinese_error(collaboration):
    client, _, ids, *_ = collaboration
    response = client.post("/surveys", headers=ids["b_user"][0], json=config(phone_limit=0))
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)
    assert "问卷" in response.json()["detail"]


@pytest.mark.parametrize("field,delta,state", [
    ("start_at", 1, "not_started"), ("end_at", -1, "closed"),
])
def test_public_collection_window_is_enforced(collaboration, field, delta, state, monkeypatch):
    from datetime import datetime, timedelta, timezone
    monkeypatch.setenv("SURVEY_SECRET_KEY", "survey-window-test-secret-" * 3)
    client, _, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids, **{
        field: (datetime.now(timezone.utc) + timedelta(days=delta)).isoformat(),
    }))
    path = f'/public/surveys/{row["public_token"]}'
    assert client.get(path).json()["data"]["collection_state"] == state
    assert client.post(path + "/identify", json={"phone": "13800138000", "consent": True}).status_code == 409


def test_draft_is_unavailable_and_invalid_time_order_rejected(collaboration):
    client, _, ids, *_ = collaboration
    row = create(client, ids)
    assert client.get(f'/public/surveys/{row["public_token"]}').json()["data"]["collection_state"] == "unavailable"
    assert client.post("/surveys", headers=ids["b_user"][0], json=config(
        start_at="2026-12-02T00:00:00+08:00", end_at="2026-12-01T00:00:00+08:00",
    )).status_code == 422
