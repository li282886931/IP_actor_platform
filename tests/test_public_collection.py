from datetime import date

from app.models import DataAsset, DataRecord, DataSource
from app.models import ExternalDataJob
from app.models import Project
from app.models import ProjectWorkEvent
from app.services import get_or_create_default_context
from app.services.public_collection import (
    is_trusted_public_url,
    plan_project_collection,
)
from test_main import organizer_project_headers
from test_main import make_temp_session, make_test_client
from test_live_analysis import live


def _project(db, tenant_id, **values):
    project = Project(
        tenant_id=tenant_id,
        name=values.get("name", "公开资料采集项目"),
        artist_name=values.get("artist_name", "测试艺人"),
        city=values.get("city", "杭州"),
        venue=values.get("venue", ""),
        schedule=values.get("schedule", ""),
    )
    db.add(project)
    db.flush()
    return project


def _source(db, tenant_id, connector_key):
    source = DataSource(
        tenant_id=tenant_id,
        name=f"{connector_key} source",
        source_kind="api",
        connector_key=connector_key,
        status="active",
        credential_ref=f"{connector_key}_prod",
    )
    db.add(source)
    db.flush()
    return source


def test_plan_project_collection_creates_eligible_active_sources(monkeypatch):
    sessions = make_temp_session(monkeypatch)
    from app.services.seeding import init_db

    init_db()
    with sessions() as db:
        tenant, _ = get_or_create_default_context(db)
        project = _project(db, tenant.id)
        _source(db, tenant.id, "baidu_search")
        _source(db, tenant.id, "amap")
        _source(db, tenant.id, "volcengine_search")
        _source(db, tenant.id, "qweather")
        planned = plan_project_collection(
            db, project, trigger="project_created", run_date=date(2026, 12, 11),
        )
        db.commit()

        assert [job.provider for job in planned] == ["amap", "baidu_search", "volcengine_search"]
        assert planned[-1].parameters["allowed_domains"]
        assert all(job.status == "queued" for job in planned)
        assert all(job.parameters["data_source_id"] for job in planned)
        assert all(job.parameters["run_date"] == "2026-12-11" for job in planned)
        assert db.query(ExternalDataJob).filter_by(project_id=project.id).count() == 3


def test_plan_project_collection_records_skipped_event_for_missing_search_terms(monkeypatch):
    sessions = make_temp_session(monkeypatch)
    from app.services.seeding import init_db

    init_db()
    with sessions() as db:
        tenant, _ = get_or_create_default_context(db)
        project = _project(
            db, tenant.id, name="", artist_name="", city="", venue="", schedule="",
        )
        _source(db, tenant.id, "baidu_search")
        planned = plan_project_collection(
            db, project, trigger="project_created", run_date=date(2026, 12, 11),
        )
        db.commit()

        assert planned == []
        events = db.query(ProjectWorkEvent).all()
        assert len(events) == 1
        assert events[0].payload["skip_reason"] == (
            "project name, artist, city, venue, or schedule is required"
        )


def test_plan_project_collection_is_idempotent_per_source_and_day(monkeypatch):
    sessions = make_temp_session(monkeypatch)
    from app.services.seeding import init_db

    init_db()
    with sessions() as db:
        tenant, _ = get_or_create_default_context(db)
        project = _project(db, tenant.id)
        _source(db, tenant.id, "baidu_search")
        first = plan_project_collection(
            db, project, trigger="daily", run_date=date(2026, 12, 11),
        )
        second = plan_project_collection(
            db, project, trigger="daily", run_date=date(2026, 12, 11),
        )
        db.commit()

        assert len(first) == 1
        assert second == []
        assert db.query(ExternalDataJob).filter_by(project_id=project.id).count() == 1
        assert db.query(ProjectWorkEvent).filter_by(project_id=project.id).count() == 1


def test_domain_policy_accepts_trusted_sources_and_rejects_unapproved_hosts():
    assert is_trusted_public_url("https://www.damai.cn/event/1")
    assert is_trusted_public_url("https://www.gov.cn/zfxxgk/notice")
    assert not is_trusted_public_url("https://example.invalid/article")


def test_public_search_keeps_single_keyword_hits_and_reuses_records(live, monkeypatch):
    from app.integrations import live_reads

    client, sessions, headers, (project_id, _, _) = live
    monkeypatch.setenv("DATA_CONNECTOR_SECRET_BAIDU_SEARCH_PROD", "test-search-key")
    with sessions() as db:
        project = db.get(Project, project_id)
        project.name, project.city, project.artist_name = "拾光影歌云南站", "曲靖", "测试歌手"
        source_id = _source(db, project.tenant_id, "baidu_search").id
        first = plan_project_collection(db, project, trigger="daily", run_date=date(2026, 12, 20))[0]
        second = plan_project_collection(db, project, trigger="daily", run_date=date(2026, 12, 21))[0]
        ids = first.id, second.id
        assert first.parameters["search_keywords"] == ["拾光影歌", "测试歌手", "曲靖"]
        db.commit()

    searched = []
    common = {"title": "拾光影歌 曲靖演出资料", "url": "https://www.damai.cn/show/combined", "date": "2026-12-10"}

    def request(method, url, **kwargs):
        query = kwargs["json"]["messages"][0]["content"]
        searched.append(query)
        if query == "测试歌手":
            return {"references": []}, {}
        if query == "曲靖":
            return {"references": [common, {"title": "曲靖同期演出公告",
                "url": "https://www.gov.cn/event/city", "date": "2026-12-10"},
                {"title": "内容无匹配", "url": "https://www.gov.cn/event/unmatched"}]}, {}
        return {"references": [common]}, {}

    monkeypatch.setattr(live_reads, "request_json", request)
    for job_id in ids:
        response = client.post(f"/external-data/jobs/{job_id}/run", headers=headers)
        assert response.status_code == 200, response.text
        result = response.json()["data"]
        assert result["status"] == "completed", result
        assert result["result"]["search_coverage"]["succeeded"] == 3
        assert result["result"]["reference_count"] == 2

    with sessions() as db:
        records = db.query(DataRecord).join(DataAsset).filter(DataAsset.project_id == project_id,
            DataAsset.data_source_id == source_id).order_by(DataRecord.id).all()
        assert [row.value_json["matched_keywords"] for row in records] == [["拾光影歌", "曲靖"], ["曲靖"]]
        assert all(row.record_status == "needs_review" for row in records)
    assert sorted(searched) == sorted(["拾光影歌", "测试歌手", "曲靖"] * 2)


def test_project_creation_queues_initial_public_collection(monkeypatch):
    client, sessions = make_test_client(monkeypatch)
    try:
        for connector_key in ("baidu_search", "amap"):
            response = client.post("/data-sources", json={
                "name": f"initial-{connector_key}",
                "source_kind": "api",
                "connector_key": connector_key,
                "status": "active",
                "credential_ref": f"{connector_key}_prod",
            })
            assert response.status_code == 200

        project = client.post("/projects", headers=organizer_project_headers(), json={
            "name": "首次采集项目",
            "artist_name": "测试艺人",
            "city": "杭州",
        }).json()["data"]
        with sessions() as db:
            jobs = db.query(ExternalDataJob).filter_by(project_id=project["id"]).all()
            assert {job.provider for job in jobs} == {"amap", "baidu_search"}
            assert all(job.parameters["trigger"] == "public_collection" for job in jobs)
    finally:
        import main as app_module
        app_module.app.dependency_overrides.clear()
