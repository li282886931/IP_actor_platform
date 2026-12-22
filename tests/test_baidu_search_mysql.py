"""Optional integration checks against a disposable MySQL test database."""
import os
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import ConnectorDefinition, DataAsset, DataRecord, DataSource
from app.models import Evidence, ExternalDataJob, Project, Tenant
from app.routes import intelligence


@pytest.mark.parametrize("overlap", [False, True])
def test_mysql_concurrent_search_current_reads_and_long_urls(monkeypatch, overlap):
    database_url = os.environ.get("BAIDU_TEST_MYSQL_URL")
    if not database_url:
        pytest.skip("Disposable MySQL test database is not configured")
    url = make_url(database_url)
    assert url.get_backend_name() == "mysql" and url.database == "baidu_search_test"
    engine = create_engine(database_url, isolation_level="REPEATABLE READ")
    sessions = sessionmaker(bind=engine)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    long_url = "https://news.example.org/" + "a" * 300
    with sessions() as db:
        db.add(Tenant(id=1, name="搜索并发测试空间"))
        db.flush()
        project = Project(tenant_id=1, name="搜索并发测试项目")
        definition = ConnectorDefinition(
            key="baidu_search", name="百度搜索", source_kind="api",
            domain="general", auth_type="bearer", adapter_key="baidu_search",
        )
        db.add_all([project, definition])
        db.flush()
        source = DataSource(
            tenant_id=1, name="搜索测试源", source_kind="api",
            connector_key="baidu_search", status="active",
            credential_ref="BAIDU_SEARCH_PROD", definition_id=definition.id,
        )
        db.add(source)
        db.flush()
        jobs = [ExternalDataJob(
            tenant_id=1, project_id=project.id, source_type="api",
            provider="baidu_search", query="苏州演出",
            parameters={"data_source_id": source.id},
        ) for _ in range(2)]
        db.add_all(jobs)
        db.commit()
        job_ids = [job.id for job in jobs]
    monkeypatch.setenv("DATA_CONNECTOR_SECRET_BAIDU_SEARCH_PROD", "test-only-token")
    monkeypatch.setattr(intelligence, "get_default_tenant_id", lambda db: 1)
    first_in_network = threading.Event()
    second_at_lock = threading.Event()
    calls = []
    def before_execute(conn, cursor, statement, parameters, context, executemany):
        if threading.current_thread().name == "second" and "data_sources" in statement and "FOR UPDATE" in statement:
            second_at_lock.set()
    event.listen(engine, "before_cursor_execute", before_execute)
    def request(*args, **kwargs):
        calls.append(threading.current_thread().name)
        if threading.current_thread().name == "first":
            first_in_network.set()
            assert second_at_lock.wait(10)
        references = [{"url": long_url, "content": "公开资料<think>内部推理未闭合"}]
        if overlap and threading.current_thread().name == "second":
            references.append({"url": "https://news.example.org/new"})
        return {"references": references}, {}
    monkeypatch.setattr("app.integrations.live_reads.request_json", request)
    def run(index):
        threading.current_thread().name = "first" if index == 0 else "second"
        with sessions() as db:
            if index == 1:
                assert first_in_network.wait(10)
                # Deliberately establish a stale consistent-read snapshot before waiting.
                assert db.query(DataAsset).count() == 0
            return intelligence.run_external_data_job(job_ids[index], db=db)
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(run, index) for index in range(2)]
            results = [future.result(timeout=30) for future in futures]
        assert all(result["data"]["status"] == "completed" for result in results)
        assert len(calls) == 2
        with sessions() as db:
            assert db.query(DataAsset).count() == (2 if overlap else 1)
            assert db.query(DataRecord).count() == (2 if overlap else 1)
            assert db.query(Evidence).count() == (2 if overlap else 1)
            record = db.query(DataRecord).order_by(DataRecord.id).first()
            assert len(record.entity_id) == 64
            assert record.value_json["source_url"] == long_url
            assert record.value_json["summary"] == "公开资料"
    finally:
        Base.metadata.drop_all(engine)
        engine.dispose()
