"""Import an administrator-collected research snapshot into existing evidence tables.

Call import_snapshot with an authenticated administrator-selected tenant/project.
This module does not implement a search API or scheduled collection.
"""

import hashlib
import json
from datetime import datetime, timezone
from urllib.parse import urlsplit


def validate_snapshot(snapshot):
    if not isinstance(snapshot, dict) or snapshot.get("schema_version") != 1:
        raise ValueError("资料快照格式错误")
    if snapshot.get("collection_method") != "manual_search_snapshot":
        raise ValueError("必须明确标记本轮人工综合检索快照")
    for key in ("tenant_id", "project_id"):
        if type(snapshot.get(key)) is not int or snapshot[key] <= 0:
            raise ValueError("租户与项目编号错误")
    if not snapshot.get("title"):
        raise ValueError("资料标题不能为空")
    captured = datetime.fromisoformat(snapshot["captured_at"])
    if captured.tzinfo is None:
        raise ValueError("采集时间必须包含时区")
    sources = snapshot.get("sources") or []
    source_ids = set()
    for source in sources:
        source_id = source.get("id")
        if not source_id or source_id in source_ids:
            raise ValueError("来源编号不能为空或重复")
        source_ids.add(source_id)
        parsed = urlsplit(source.get("url") or "")
        if parsed.scheme not in {"https", "http"} or not parsed.netloc:
            raise ValueError("来源地址错误")
        if not source.get("title") or not source.get("publisher"):
            raise ValueError("来源标题与发布方不能为空")
        if source.get("access_status") != "full_text_read":
            raise ValueError("来源必须已实际读取")
        if "published_at" not in source:
            raise ValueError("来源发布日期缺失；未知日期应显式填空")
    records = snapshot.get("records") or []
    if not records:
        raise ValueError("资料记录不能为空")
    record_ids = set()
    source_events = set()
    for record in records:
        if not record.get("id") or record["id"] in record_ids:
            raise ValueError("记录编号重复或缺失")
        record_ids.add(record["id"])
        if record.get("source_id") not in source_ids:
            raise ValueError("记录缺少对应来源")
        event_key = record.get("event_key") or ""
        if not event_key or len(event_key) > 128:
            raise ValueError("演出索引错误")
        pair = (record["source_id"], event_key)
        if pair in source_events:
            raise ValueError("相同来源的演出记录重复")
        source_events.add(pair)
        if not record.get("title") or not record.get("summary"):
            raise ValueError("记录标题与摘要不能为空")
        if record.get("verification_status") != "needs_review":
            raise ValueError("综合检索资料必须保持待核验")
        for key in ("actual_sales", "actual_revenue", "actual_occupancy"):
            if key not in record or record[key] is not None:
                raise ValueError("本轮不得写入推算的实际销量、票房或上座率")
        for date in record.get("event_dates") or []:
            datetime.strptime(date, "%Y-%m-%d")
    return snapshot


def import_snapshot(db, snapshot, report_content, *, store=None, provider=None):
    """Atomically add evidence, a file asset and source-traceable records.

    Lock the project row to serialize this importer's concurrent runs in MySQL.
    Exact captures reuse the asset; identical source-event facts in later captures
    reuse existing records. Historical facts and financial parameters are untouched.
    """
    from app.models import ConnectorDefinition, DataAsset, DataRecord, DataSource, Evidence, Project
    from app.integrations.object_storage import current_oss_provider, store_generated_report

    validate_snapshot(snapshot)
    if not isinstance(report_content, bytes) or not report_content.strip():
        raise ValueError("研究报告不能为空")
    provider = provider or current_oss_provider()
    if provider not in {"aliyun-oss", "minio"}:
        raise ValueError("资料归档必须使用真实对象存储")
    store = store or store_generated_report
    tenant_id, project_id = snapshot["tenant_id"], snapshot["project_id"]
    content = json.dumps(snapshot, ensure_ascii=False, sort_keys=True, indent=2).encode("utf-8")
    digest = hashlib.sha256(content).hexdigest()
    captured_at = datetime.fromisoformat(snapshot["captured_at"]).astimezone(timezone.utc).replace(tzinfo=None)
    try:
        project = db.query(Project).filter_by(id=project_id, tenant_id=tenant_id).with_for_update().first()
        if not project:
            raise ValueError("项目不存在或不属于指定租户")
        asset = db.query(DataAsset).filter_by(
            tenant_id=tenant_id, project_id=project_id,
            asset_type="public_research_snapshot", content_hash=digest,
        ).first()
        if asset:
            result = {
                "created": False, "asset_id": asset.id, "content_hash": digest,
                "record_count": len(snapshot["records"]), "new_record_count": 0,
            }
            db.commit()
            return result

        prefix = f"research/tenant-{tenant_id}/project-{project_id}/{digest}"
        stored_json = store(provider, f"{prefix}.json", content, "application/json; charset=utf-8")
        stored_report = store(provider, f"{prefix}.md", report_content, "text/markdown; charset=utf-8")
        source = db.query(DataSource).filter_by(
            tenant_id=tenant_id, name="综合检索演出资料·人工采集快照",
        ).first()
        if not source:
            definition = db.query(ConnectorDefinition).filter_by(key="organizer_files").first()
            source = DataSource(
                tenant_id=tenant_id, name="综合检索演出资料·人工采集快照",
                source_kind="file", connector_key="organizer_files",
                definition_id=definition.id if definition else None, status="active",
                scope_config={"collection_method": "manual_search_snapshot",
                              "requires_human_verification": True},
            )
            db.add(source)
            db.flush()
        asset = DataAsset(
            tenant_id=tenant_id, project_id=project_id, data_source_id=source.id,
            asset_type="public_research_snapshot", source_uri=stored_json["file_url"],
            content_hash=digest, captured_at=captured_at, status="needs_review",
            raw_payload_ref=stored_json["file_url"], visibility="project",
        )
        db.add(asset)
        db.flush()
        sources = {s["id"]: s for s in snapshot["sources"]}
        record_ids, evidence_ids = [], []
        new_count = 0
        for record in snapshot["records"]:
            original = sources[record["source_id"]]
            identity = {k: v for k, v in record.items() if k not in {"id", "source_id"}}
            identity["source_url"] = original["url"]
            record_hash = hashlib.sha256(
                json.dumps(identity, ensure_ascii=False, sort_keys=True).encode("utf-8")
            ).hexdigest()
            previous = db.query(DataRecord).join(DataAsset).filter(
                DataRecord.tenant_id == tenant_id, DataAsset.project_id == project_id,
                DataRecord.entity_type == "performance",
                DataRecord.entity_id == record["event_key"],
                DataRecord.metric_key == "historical_performance_reference",
            ).all()
            existing = next((r for r in previous if (r.lineage or {}).get("record_hash") == record_hash), None)
            if existing:
                record_ids.append(existing.id)
                evidence_ids.append(existing.lineage["evidence_id"])
                continue
            evidence = Evidence(
                project_id=project_id, name=f"演出参考｜{record['title']}"[:255],
                file_url=stored_json["file_url"], evidence_type="document",
                source="public-research-snapshot", status="needs_review",
                meta={**stored_json, "content_hash": digest, "asset_id": asset.id,
                      "record_id_in_snapshot": record["id"], "source_url": original["url"],
                      "published_at": original["published_at"], "captured_at": snapshot["captured_at"],
                      "source_title": original["title"], "summary": record["summary"],
                      "issues": record.get("issues") or [], "event_key": record["event_key"]},
            )
            db.add(evidence)
            db.flush()
            data_record = DataRecord(
                tenant_id=tenant_id, asset_id=asset.id, entity_type="performance",
                entity_id=record["event_key"], metric_key="historical_performance_reference",
                value_json=record, observed_at=captured_at, record_status="needs_review",
                lineage={"source_url": original["url"], "source_id": original["id"],
                         "publisher": original["publisher"], "published_at": original["published_at"],
                         "captured_at": snapshot["captured_at"], "record_hash": record_hash,
                         "evidence_id": evidence.id, "collection_method": snapshot["collection_method"]},
            )
            db.add(data_record)
            db.flush()
            record_ids.append(data_record.id)
            evidence_ids.append(evidence.id)
            new_count += 1
        report = Evidence(
            project_id=project_id, name=snapshot["title"][:255],
            file_url=stored_report["file_url"], evidence_type="document",
            source="public-research-snapshot", status="needs_review",
            meta={**stored_report, "content_hash": hashlib.sha256(report_content).hexdigest(),
                  "snapshot_hash": digest, "asset_id": asset.id,
                  "record_ids": record_ids, "evidence_ids": evidence_ids,
                  "captured_at": snapshot["captured_at"], "collection_method": snapshot["collection_method"]},
        )
        db.add(report)
        db.flush()
        result = {
            "created": True, "asset_id": asset.id, "data_source_id": source.id,
            "report_evidence_id": report.id, "evidence_ids": evidence_ids,
            "record_ids": record_ids, "record_count": len(record_ids), "new_record_count": new_count,
            "content_hash": digest,
        }
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise
