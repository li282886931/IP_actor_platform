import copy
import importlib.util
import os
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

os.environ.setdefault("DATABASE_URL", "sqlite://")


def importer():
    path = Path(__file__).parents[1] / "tools/import_public_research_snapshot.py"
    assert path.exists(), "Research snapshot importer is not implemented"
    spec = importlib.util.spec_from_file_location("research_snapshot", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def snapshot():
    return {
        "schema_version": 1,
        "project_id": 1,
        "tenant_id": 1,
        "title": "演出资料采集",
        "captured_at": "2026-12-08T10:00:00+08:00",
        "collection_method": "manual_search_snapshot",
        "sources": [{
            "id": "S01", "title": "票务页面", "publisher": "票务平台",
            "url": "https://example.org/event/1", "published_at": None,
            "access_status": "full_text_read",
        }],
        "records": [{
            "id": "R01", "source_id": "S01", "event_key": "artist-city-2025",
            "title": "演出公告", "artists": ["艺人"], "city": "杭州",
            "venue": "体育馆", "event_dates": ["2025-07-12"],
            "event_status": "past_announcement_only",
            "summary": "仅公告，尚未取得演后或结算资料。",
            "verification_status": "needs_review",
            "ticket_prices_cny": [], "actual_sales": None,
            "actual_revenue": None, "actual_occupancy": None,
            "issues": ["缺少结算资料"],
        }],
    }


def test_requires_source_trace_and_rejects_financial_conversion(snapshot):
    module = importer()
    assert module.validate_snapshot(snapshot) == snapshot
    for field, value in [("actual_sales", 8170), ("actual_revenue", 1000)]:
        invalid = copy.deepcopy(snapshot)
        invalid["records"][0][field] = value
        with pytest.raises(ValueError, match="实际"):
            module.validate_snapshot(invalid)
    invalid = copy.deepcopy(snapshot)
    invalid["records"][0]["source_id"] = "missing"
    with pytest.raises(ValueError, match="来源"):
        module.validate_snapshot(invalid)


def test_rejects_empty_duplicate_and_unreviewed_records(snapshot):
    module = importer()
    for records in [[], snapshot["records"] * 2]:
        invalid = copy.deepcopy(snapshot)
        invalid["records"] = records
        with pytest.raises(ValueError):
            module.validate_snapshot(invalid)
    invalid = copy.deepcopy(snapshot)
    invalid["records"][0]["verification_status"] = "verified"
    with pytest.raises(ValueError, match="待核验"):
        module.validate_snapshot(invalid)


@pytest.fixture
def db():
    from app.database import Base
    import app.models  # Register foreign key tables.
    from app.models import Project, Tenant

    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(Tenant(id=1, name="研究测试"))
        session.flush()
        session.add(Project(id=1, tenant_id=1, name="研究项目"))
        session.commit()
        yield session
    engine.dispose()


def test_import_is_idempotent_and_keeps_business_facts_untouched(snapshot, db):
    from app.models import DataAsset, DataRecord, Evidence, Fact

    module = importer()
    stored = {}

    def store(provider, key, content, content_type):
        stored[key] = content
        return {"provider": provider, "bucket": "test-bucket", "object_key": key,
                "file_url": f"oss://test-bucket/{key}", "size": len(content)}

    first = module.import_snapshot(db, snapshot, b"# Report", store=store, provider="aliyun-oss")
    second = module.import_snapshot(db, snapshot, b"# Report", store=store, provider="aliyun-oss")
    assert first["created"] is True
    assert second["created"] is False
    assert first["asset_id"] == second["asset_id"]
    assert db.query(DataAsset).count() == 1
    assert db.query(DataRecord).count() == 1
    assert db.query(Evidence).count() == 2
    assert db.query(Fact).count() == 0
    assert len(stored) == 2
    record = db.query(DataRecord).one()
    assert record.record_status == "needs_review"
    assert record.value_json["actual_revenue"] is None
    assert record.lineage["source_url"] == snapshot["sources"][0]["url"]
    assert all(e.status == "needs_review" and e.meta["bucket"] for e in db.query(Evidence))


def test_wrong_tenant_cannot_upload_or_write(snapshot, db):
    from app.models import DataAsset

    module = importer()
    snapshot["tenant_id"] = 999
    with pytest.raises(ValueError, match="项目"):
        module.import_snapshot(db, snapshot, b"# Report",
                               store=lambda *args: pytest.fail("Must not upload"),
                               provider="aliyun-oss")
    assert db.query(DataAsset).count() == 0


def test_storage_failure_does_not_leave_database_rows(snapshot, db):
    from app.models import DataAsset, DataSource, Evidence

    module = importer()

    def store(*args):
        raise RuntimeError("storage failed")

    with pytest.raises(RuntimeError, match="storage failed"):
        module.import_snapshot(db, snapshot, b"# Report", store=store, provider="aliyun-oss")
    assert db.query(DataAsset).count() == 0
    assert db.query(DataSource).count() == 0
    assert db.query(Evidence).count() == 0


def test_new_capture_keeps_identical_source_records_deduplicated(snapshot, db):
    from app.models import DataRecord, Evidence

    module = importer()

    def store(provider, key, content, content_type):
        return {"provider": provider, "bucket": "bucket", "object_key": key,
                "file_url": f"oss://bucket/{key}", "size": len(content)}

    module.import_snapshot(db, snapshot, b"# Report", store=store, provider="aliyun-oss")
    snapshot["captured_at"] = "2026-12-09T10:00:00+08:00"
    result = module.import_snapshot(db, snapshot, b"# Report", store=store, provider="aliyun-oss")
    assert result["new_record_count"] == 0
    assert db.query(DataRecord).count() == 1
    # One source evidence, and a separate report for each capture.
    assert db.query(Evidence).count() == 3


def test_delivered_snapshot_has_complete_trace_and_matching_report():
    import json

    directory = Path(__file__).parents[1] / "docs/delivery"
    snapshot = json.loads((directory / "2026-12-08-performance-research.json").read_text())
    importer().validate_snapshot(snapshot)
    report = (directory / "2026-12-08-performance-research.md").read_text()
    assert len(snapshot["sources"]) == 11
    assert len(snapshot["records"]) == 14
    assert len({r["event_key"] for r in snapshot["records"]}) == 8
    for source in snapshot["sources"]:
        assert source["url"] in report
        assert f'id="{source["id"].lower()}"' in report
    assert all(r["issues"] and r["supporting_excerpt"] for r in snapshot["records"])
