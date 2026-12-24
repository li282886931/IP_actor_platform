from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from test_collaboration import collaboration
from app.models import Artist, Tenant, TenantMember, User


def next_month():
    today = datetime.now(ZoneInfo("Asia/Shanghai"))
    return f"{today.year + (today.month == 12):04d}-{today.month % 12 + 1:02d}"


@pytest.fixture
def demand(collaboration):
    client, sessions, ids, *_ = collaboration
    with sessions() as db:
        artists = db.query(Artist).order_by(Artist.id).limit(2).all()
        artist_ids = [a.id for a in artists]
    body = {"artist_id": artist_ids[0], "city": "成都", "month": next_month(),
            "action": "want", "request_key": "first-want"}

    def write(payload=None, account="c_user", headers=None):
        return client.post("/collaboration/audience-demand",
                           headers=headers or ids[account][0], json={**body, **(payload or {})})

    def read(params=None, account="c_user", headers=None):
        return client.get("/collaboration/audience-demand",
                          headers=headers or ids[account][0],
                          params={"city": "成都", "month": next_month(), **(params or {})})

    return client, sessions, ids, artist_ids, write, read


def test_empty_board_returns_actual_catalog_and_no_fabricated_ranks(demand):
    _, _, _, artists, _, read = demand
    response = read()
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["ranking"] == []
    assert data["total_intents"] == data["total_artists"] == 0
    assert artists[0] in [a["id"] for a in data["artists"]]
    assert data["source"] == "本站观众意向"
    assert data["updated_at"]


def test_want_is_idempotent_and_cancel_restore_do_not_duplicate(demand):
    _, sessions, _, _, write, read = demand
    first = write()
    assert first.status_code == 200, first.text
    assert write().json() == first.json()
    assert write({"request_key": "repeat-want"}).status_code == 200
    row = read().json()["data"]["ranking"][0]
    assert row["want_count"] == row["new_7d"] == 1
    assert row["wanted"] is True
    assert write({"action": "cancel", "request_key": "cancel"}).status_code == 200
    assert read().json()["data"]["ranking"] == []
    assert write({"request_key": "restore"}).status_code == 200
    assert read().json()["data"]["ranking"][0]["want_count"] == 1
    from app.models import AudienceDemand
    with sessions() as db:
        assert db.query(AudienceDemand).count() == 1


def test_city_and_month_are_separate_and_request_key_conflicts(demand):
    _, _, _, _, write, read = demand
    assert write({"city": " 成都 "}).status_code == 200
    assert read().json()["data"]["total_intents"] == 1
    assert read({"city": "北京"}).json()["data"]["ranking"] == []
    assert read({"month": "2020-01"}).json()["data"]["ranking"] == []
    assert write({"city": "北京"}).status_code == 409
    assert write({"city": "北京", "request_key": "beijing"}).status_code == 200
    assert read({"city": "北京"}).json()["data"]["total_intents"] == 1


@pytest.mark.parametrize("payload", [
    {"city": " "}, {"city": "成" * 129}, {"month": "2026-13"}, {"month": "2026-1"},
    {"month": "2020-01"}, {"artist_id": -1}, {"action": "other"},
])
def test_invalid_intents_are_rejected(demand, payload):
    *_, write, _ = demand
    assert write(payload).status_code == 422


def test_unknown_artist_is_rejected(demand):
    *_, write, _ = demand
    assert write({"artist_id": 99999999}).status_code == 404


@pytest.mark.parametrize("params", [{"month": "2026-13"}, {"limit": 3}, {"city": "成" * 129}])
def test_invalid_board_filters_are_rejected(demand, params):
    *_, read = demand
    assert read(params).status_code == 422


def test_board_and_writes_require_an_authenticated_audience(demand):
    client, _, _, _, write, read = demand
    assert client.get("/collaboration/audience-demand").status_code == 401
    assert read(headers={"Authorization": "Bearer forged"}).status_code == 401
    for account in ["root", "b_user", "brand_user", "artist_user"]:
        assert read(account=account).status_code == 403
        assert write(account=account).status_code == 403


def test_other_space_is_isolated_and_exposes_no_audience_identity(demand):
    _, sessions, ids, _, write, read = demand
    assert write().status_code == 200
    with sessions() as db:
        tenant = Tenant(name="另一个观众空间", status="active")
        db.add(tenant)
        db.flush()
        db.add(TenantMember(tenant_id=tenant.id, user_id=ids["c_user"][1]["user"]["id"], role="member"))
        db.commit()
        other_id = tenant.id
    headers = {**ids["c_user"][0], "X-Tenant-Id": str(other_id)}
    assert read(headers=headers).json()["data"]["ranking"] == []
    assert write(headers=headers).status_code == 200
    assert read().json()["data"]["total_intents"] == 1
    public = read().json()["data"]["ranking"][0]
    assert not {"user_id", "phone", "account", "users", "tenant_id"}.intersection(public)


def test_sorting_recent_count_limit_and_inactive_users(demand):
    _, sessions, ids, artists, write, read = demand
    assert write().status_code == 200
    from app.models import AudienceDemand
    with sessions() as db:
        tenant_id = ids["c_user"][1]["current_tenant"]["id"]
        own = db.query(AudienceDemand).one()
        own.created_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=8)
        for number in range(51):
            artist = Artist(name=f"统计测试艺人{number}")
            db.add(artist)
            db.flush()
            db.add(AudienceDemand(tenant_id=tenant_id, user_id=own.user_id, artist_id=artist.id,
                                  city="成都", month=next_month(), status="active"))
        user = User(name="第二位观众", account="demand-extra", group_code="Audience", status="active")
        db.add(user)
        db.flush()
        db.add(TenantMember(tenant_id=tenant_id, user_id=user.id, role="member"))
        db.add(AudienceDemand(tenant_id=tenant_id, user_id=user.id, artist_id=artists[0],
                              city="成都", month=next_month(), status="active"))
        db.commit()
        extra_id = user.id
    data = read({"limit": 50}).json()["data"]
    assert len(data["ranking"]) == 50
    assert data["total_artists"] == 52
    assert data["total_intents"] == 53
    assert data["ranking"][0]["artist_id"] == artists[0]
    assert data["ranking"][0]["want_count"] == 2
    assert data["ranking"][0]["new_7d"] == 1
    assert len(read({"limit": 100}).json()["data"]["ranking"]) == 52
    assert write({"action": "cancel", "request_key": "cancel-old"}).status_code == 200
    assert write({"request_key": "restore-old"}).status_code == 200
    assert read().json()["data"]["ranking"][0]["new_7d"] == 1
    with sessions() as db:
        db.get(User, extra_id).status = "disabled"
        db.commit()
    assert read().json()["data"]["total_intents"] == 52
