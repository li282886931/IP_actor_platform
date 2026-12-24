from datetime import datetime, timedelta, timezone

from test_collaboration import collaboration  # noqa: F401


def test_private_card_and_reviewed_opening_application(collaboration):
    client, sessions, identities, project, _, _, _, _ = collaboration
    from app.models import User
    with sessions() as db:
        db.query(User).filter_by(account="artist_user").one().artist_id = None
        db.commit()

    def post(account, route, body):
        return client.post("/artist-entry/" + route, headers=identities[account][0], json=body)

    def get(route, account=None):
        return client.get("/artist-entry/" + route, headers=identities[account][0] if account else {})

    card = {"name": "独立艺人", "city": "成都", "format": "独唱", "work_url": "https://example.org/work"}
    created = post("artist_user", "card", {"card": card, "request_key": "card"})
    assert created.status_code == 200, created.text
    assert get("card", "artist_user").json()["data"]["card"] == card
    assert get("card", "brand_user").status_code == 403
    assert get("card").status_code == 401
    now = datetime.now(timezone.utc)
    opening = {"project_id": project, "title": "公开招募", "host": "演出主办方",
               "city": "成都", "source_url": "https://example.org/call", "formats": ["独唱"], "newcomers": True,
               "starts_at": (now+timedelta(days=9)).isoformat(), "deadline_at": (now+timedelta(days=3)).isoformat(),
               "request_key": "opening"}
    drafted = post("b_user", "openings", opening)
    assert drafted.status_code == 200, drafted.text
    uid = drafted.json()["data"]["id"]
    assert get("openings").json()["data"] == []
    assert get(f"openings/{uid}").status_code == 404
    assert post("b_user", f"openings/{uid}/approve", {"request_key": "approve"}).status_code == 403
    assert post("root", f"openings/{uid}/approve", {"request_key": "approve"}).status_code == 200
    public = get("openings").json()["data"][0]
    assert public["id"] == uid
    assert not {"project_id", "owner_id", "tenant_id"}.intersection(public)
    body = {"card_revision":1,"available":"周六晚","reason":"可独唱","consent":True,"request_key":"apply"}
    assert post("artist_user", f"openings/{uid}/apply", {**body,"consent":False}).status_code == 422
    sent = post("artist_user", f"openings/{uid}/apply", body)
    assert sent.status_code == 200, sent.text
    data = sent.json()["data"]
    assert data["status"] == "delivered"
    assert post("artist_user", f"openings/{uid}/apply", body).json()["data"] == data
    assert post("artist_user", f"openings/{uid}/apply", {**body,"request_key":"duplicate"}).status_code == 409
    received = get(f"openings/{uid}/applications", "b_user").json()["data"]
    assert received[0]["card"] == {key:card[key] for key in ("name","city","format")}
    assert get(f"openings/{uid}/applications", "brand_user").status_code == 403
    assert get("applications", "artist_user").json()["data"] == [data]
    route = f"openings/{uid}/applications/{data['id']}"
    assert post("b_user", route, {"action":"needs_more","revision":1,"note":"补充作品",
                "supplement_until":(now+timedelta(days=2)).isoformat(),"request_key":"review"}).status_code == 200
    result = post("artist_user", f"openings/{uid}/apply", {**body,"share_work":True,"request_key":"supplement"})
    assert result.status_code == 200
    assert result.json()["data"]["id"] == data["id"]
    received = get(f"openings/{uid}/applications", "b_user").json()["data"]
    assert received[0]["card"]["work_url"] == card["work_url"]

    manage = f"manage/openings/{uid}"
    assert get("manage/openings", "brand_user").status_code == 403
    assert get("manage/openings", "root").json()["data"]["openings"] == []
    managed = get("manage/openings", "b_user").json()["data"]
    assert managed["projects"] == [{"id": project, "name": "协作项目"}]
    row = managed["openings"][0]
    assert row["status"] == "open"
    pause = {"action": "pause", "revision": row["revision"], "request_key": "pause"}
    assert post("root", manage, pause).status_code == 403
    result = post("b_user", manage, pause)
    assert result.status_code == 200, result.text
    paused = result.json()["data"]
    assert paused["status"] == "paused"
    assert get("openings").json()["data"] == []
    assert get(f"openings/{uid}").status_code == 404
    assert get(f"openings/{uid}/applications", "b_user").json()["data"][0]["id"] == data["id"]
    assert post("b_user", manage, {**pause, "request_key": "stale-pause"}).status_code == 409
    result = post("b_user", manage, {"action": "resume", "revision": paused["revision"], "request_key": "resume"})
    assert result.status_code == 200
    assert get("openings").json()["data"][0]["id"] == uid
    closed = post("b_user", manage, {"action": "close", "revision": result.json()["data"]["revision"], "request_key": "close"})
    assert closed.json()["data"]["status"] == "closed"
    invitation = post("b_user", route, {"action": "invited", "revision": received[0]["revision"],
                                        "note": "请确认演出时段与报酬", "request_key": "invite"})
    assert invitation.status_code == 200, invitation.text
    assert get("applications", "artist_user").json()["data"][0]["status"] == "invited"
    assert get("openings").json()["data"] == []
    from app.models import ProjectGrant
    with sessions() as db:
        assert db.query(ProjectGrant).filter_by(project_id=project, user_id=identities["artist_user"][1]["user"]["id"]).count() == 0
