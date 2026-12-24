import copy
import os
import secrets
from datetime import datetime, timezone

from fastapi import HTTPException
from app.models import Project, User
from app.models.surveys import Survey, SurveyVersion, SurveySubmission, SurveyAudit


def fail(status, detail):
    raise HTTPException(status_code=status, detail=detail)


def sms_configured():
    from app.integrations.survey_sms import sms_configured as configured
    return configured()


def require_owner_role(ctx):
    if ctx.user.group_code != "Organizer":
        fail(403, "仅主办方可管理调查问卷")


def owned(db, ctx, survey_id):
    require_owner_role(ctx)
    row = db.query(Survey).filter_by(id=survey_id, tenant_id=ctx.tenant.id,
                                    owner_id=ctx.user.id).with_for_update().first()
    if row is None:
        fail(404, "问卷不存在")
    return row


def check_revision(row, revision):
    if row.revision != revision:
        fail(409, "问卷已被更新，请刷新后重试")


def check_project(db, ctx, config):
    if config.get("project_id") is not None and not db.query(Project).filter_by(
        id=config["project_id"], tenant_id=ctx.tenant.id, created_by=ctx.user.id,
    ).first():
        fail(403, "只能关联自己空间内负责的项目")


def published(db, row, version=None):
    return db.query(SurveyVersion).filter_by(
        survey_id=row.id, version=version or row.published_version,
    ).first() if (version or row.published_version) else None


def detail(db, row):
    versions = db.query(SurveyVersion).filter_by(survey_id=row.id).order_by(SurveyVersion.version).all()
    submissions = db.query(SurveySubmission).filter_by(survey_id=row.id).all()
    snapshot = next((v for v in versions if v.version == row.published_version), None)
    return {
        "id": row.id, "status": row.status, "revision": row.revision,
        "public_token": row.public_token, "public_path": f"/q/{row.public_token}",
        "published_version": row.published_version, "draft_config": row.draft_config,
        "published_config": snapshot.config if snapshot else None,
        "versions": [{"version": v.version, "published_at": v.published_at.replace(tzinfo=timezone.utc)} for v in versions],
        "valid_count": sum(s.status == "valid" for s in submissions),
        "invalid_count": sum(s.status == "invalid" for s in submissions),
        "participant_count": len({s.participant_id for s in submissions if s.status == "valid"}),
        "created_at": row.created_at.replace(tzinfo=timezone.utc),
        "updated_at": row.updated_at.replace(tzinfo=timezone.utc),
    }


def audit(db, ctx, row, action, details=None):
    db.add(SurveyAudit(survey_id=row.id, actor_id=ctx.user.id, action=action,
                       details=details or {}))


def create(db, ctx, config):
    require_owner_role(ctx)
    check_project(db, ctx, config)
    row = Survey(tenant_id=ctx.tenant.id, owner_id=ctx.user.id,
                 public_token=secrets.token_urlsafe(24), draft_config=config)
    db.add(row)
    db.flush()
    audit(db, ctx, row, "create")
    return row


def edit(db, ctx, row, body):
    check_revision(row, body.revision)
    if row.status in ("closed", "archived"):
        fail(409, "已关闭或归档的问卷不能编辑，请复制创建新问卷")
    config = body.config.model_dump(mode="json")
    check_project(db, ctx, config)
    snapshot = published(db, row)
    if snapshot and any(config[k] != snapshot.config[k] for k in ("phone_mode", "phone_limit")):
        fail(409, "发布后手机号验证方式和累计提交次数不能修改")
    row.draft_config = config
    row.updated_at = datetime.utcnow()
    audit(db, ctx, row, "edit")
    db.flush()


def publish(db, ctx, row, revision):
    check_revision(row, revision)
    if row.status in ("closed", "archived"):
        fail(409, "该问卷不能再次发布，请复制创建新问卷")
    if not row.draft_config["questions"]:
        fail(422, "请至少添加一道题目")
    if row.draft_config["phone_mode"] == "sms" and not sms_configured():
        fail(503, "短信服务尚未配置，暂时不能发布短信验证问卷")
    version = (row.published_version or 0) + 1
    db.add(SurveyVersion(survey_id=row.id, version=version,
                         config=copy.deepcopy(row.draft_config)))
    row.published_version = version
    row.status = "published"
    row.updated_at = datetime.utcnow()
    audit(db, ctx, row, "publish", {"version": version})
    db.flush()


def change_state(db, ctx, row, body):
    check_revision(row, body.revision)
    targets = {
        ("published", "pause"): "paused", ("paused", "resume"): "published",
        ("published", "close"): "closed", ("paused", "close"): "closed",
        ("closed", "archive"): "archived", ("draft", "archive"): "archived",
    }
    target = targets.get((row.status, body.action))
    if not target:
        fail(409, "当前状态不支持此操作")
    row.status = target
    row.updated_at = datetime.utcnow()
    audit(db, ctx, row, body.action)
    db.flush()


def public_survey(db, token, lock=False):
    query = db.query(Survey).filter_by(public_token=token)
    row = (query.with_for_update() if lock else query).first()
    if row is None:
        fail(404, "问卷不存在或链接无效")
    return row


def collection_state(db, row):
    if row.status in ("paused", "closed", "archived"):
        return row.status
    snapshot = published(db, row)
    if row.status != "published" or snapshot is None:
        return "unavailable"
    now = datetime.now(timezone.utc)
    config = snapshot.config
    if config["start_at"] and datetime.fromisoformat(config["start_at"]) > now:
        return "not_started"
    if config["end_at"] and datetime.fromisoformat(config["end_at"]) <= now:
        return "closed"
    return "open"


def require_open(db, row):
    if collection_state(db, row) != "open":
        fail(409, "问卷当前未开放填写，请刷新页面查看状态")


def public_detail(db, row):
    snapshot = published(db, row)
    collector = db.get(User, row.owner_id)
    return {
        **(snapshot.config if snapshot else {"title": "问卷尚未发布", "questions": []}),
        "version": row.published_version, "collection_state": collection_state(db, row),
        "collector_name": collector.name if collector else "问卷主办方",
        "server_time": datetime.now(timezone.utc), "sms_configured": sms_configured(),
        "privacy_notice": "手机号仅用于本问卷的身份验证及累计提交次数限制；系统保存手机号摘要和脱敏号码。答卷由问卷主办方查看与分析。",
    }
