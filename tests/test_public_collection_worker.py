from datetime import date

from app.models import DataSource
from app.models import ExternalDataJob
from app.models import Project
from app.services import get_or_create_default_context
from app.workers.public_collection import run_due_public_collections
from app.services.public_collection import LOCAL_ACTIVITY, plan_daily_collection
from test_main import make_temp_session


def test_daily_worker_creates_and_executes_one_job_per_project_day(monkeypatch):
    sessions = make_temp_session(monkeypatch)
    from app.services.seeding import init_db

    init_db()
    with sessions() as db:
        tenant, _ = get_or_create_default_context(db)
        project = Project(
            tenant_id=tenant.id,
            name="每日采集项目",
            artist_name="测试艺人",
            city="杭州",
        )
        source = DataSource(
            tenant_id=tenant.id,
            name="每日百度公开资料",
            source_kind="api",
            connector_key="baidu_search",
            status="active",
            credential_ref="baidu_search_prod",
        )
        db.add_all([project, source])
        db.commit()

        calls = []
        monkeypatch.setattr(
            "app.workers.public_collection.run_collection_job",
            lambda session, job_id: calls.append(job_id) or {"status": "completed"},
        )

        first = run_due_public_collections(
            db, date(2026, 12, 11), project_ids=[project.id],
        )
        second = run_due_public_collections(
            db, date(2026, 12, 11), project_ids=[project.id],
        )

        assert first == {"created": 1, "completed": 1, "failed": 0, "skipped": 0}
        assert second == {"created": 0, "completed": 0, "failed": 0, "skipped": 0}
        assert len(calls) == 1


def test_worker_resumes_only_scheduled_activity_job(monkeypatch):
    sessions = make_temp_session(monkeypatch)
    from app.services.seeding import init_db

    init_db()
    day = date(2026, 12, 21)
    with sessions() as db:
        tenant, _ = get_or_create_default_context(db)
        project = Project(tenant_id=tenant.id, name="演唱会", city="杭州", schedule="2026-12-25")
        source = DataSource(tenant_id=tenant.id, name="公开搜索", source_kind="api",
                            connector_key="baidu_search", status="active")
        db.add_all([project, source])
        db.flush()
        job = next(job for job in plan_daily_collection(db, project, day) if job.purpose == LOCAL_ACTIVITY)
        db.add(ExternalDataJob(tenant_id=tenant.id, project_id=project.id, purpose=LOCAL_ACTIVITY,
                               provider="baidu_search", source_type="api", query=job.query,
                               status="queued", parameters=dict(job.parameters)))
        db.commit()
        calls = []
        monkeypatch.setattr("app.workers.public_collection.run_collection_job",
                            lambda _, job_id: calls.append(job_id) or {"status": "completed"})
        run_due_public_collections(db, day, project_ids=[project.id])
        assert calls == [job.id]


def test_activity_only_leaves_general_collection_untouched(monkeypatch):
    sessions = make_temp_session(monkeypatch)
    from app.services.seeding import init_db

    init_db()
    with sessions() as db:
        tenant, _ = get_or_create_default_context(db)
        project = Project(tenant_id=tenant.id, name="演唱会", city="杭州", schedule="2026-12-25")
        source = DataSource(tenant_id=tenant.id, name="公开搜索", source_kind="api",
                            connector_key="baidu_search", status="active")
        db.add_all([project, source])
        db.commit()
        calls = []
        monkeypatch.setattr("app.workers.public_collection.run_collection_job",
                            lambda _, job_id: calls.append(job_id) or {"status": "completed"})
        results = run_due_public_collections(db, date(2026, 12, 21), project_ids=[project.id], activity_only=True)
        assert results == {"created": 1, "completed": 1, "failed": 0, "skipped": 0}
        assert [row.purpose for row in db.query(ExternalDataJob).filter_by(project_id=project.id)] == [LOCAL_ACTIVITY]
        assert len(calls) == 1
