from app.core.responses import json_ok
from app.database import get_db
from app.integrations import connectors as connector_integration
from app.integrations import connector_runtime
from app.integrations.builtin_skills import SKILL_KEYS, authorize as authorize_skill
from app.integrations import douyin_mcp
from app.integrations import weibo_api
from app.integrations.baidu_search import fetch_baidu_search
from app.integrations.volcengine_search import fetch_volcengine_search
from app.integrations.project_public_search import fetch_keyword_matches
from app.models import AlertEvent
from app.models import Assumption
from app.models import DataAsset
from app.models import DataRecord
from app.models import DataSource
from app.models import ConnectorDefinition
from app.models import Evidence
from app.models import ExternalDataJob
from app.models import Fact
from app.models import Gate
from app.models import MonitoringRule
from app.models import Notification
from app.models import Project
from app.models import ProjectAnalysisJob
from app.models import ProjectVersion
from app.models import Risk
from app.models import Task
from app.schemas import AgentChatIn
from app.schemas import ExternalDataJobIn
from app.schemas import MonitoringRuleIn
from app.schemas import ProjectAnalysisJobIn
from app.services import connector_health
from app.services import get_default_tenant_id
from app.services import get_or_create_default_context
from app.services import serialize_data_asset
from app.services import serialize_external_data_job
from app.services import serialize_project_analysis_job
from app.services import serialize_task
from datetime import datetime
from datetime import timezone
from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Header
from app.services import live_analysis
from app.services.project_data import build_project_data, data_readings
from app.services.public_collection import local_activity_context, project_search_keywords
from sqlalchemy.orm import Session
from typing import Optional
import hashlib
import json


router = APIRouter()


def build_project_analysis_result(db: Session, project: Project, version: ProjectVersion, connected_data=None):
    facts = db.query(Fact).filter(Fact.project_id == project.id).all()
    assumptions = db.query(Assumption).filter(Assumption.project_id == project.id).all()
    risks = db.query(Risk).filter(Risk.project_id == project.id).all()
    gates = db.query(Gate).filter(Gate.project_id == project.id).all()
    evidences = db.query(Evidence).filter(Evidence.project_id == project.id,
                                        Evidence.evidence_type != 'report_suite').all()
    external_jobs = db.query(ExternalDataJob).filter(ExternalDataJob.project_id == project.id).all()
    finance_result = version.finance_result or {}
    neutral_profit = ((finance_result.get('scenarios') or {}).get('neutral') or {}).get('profit')

    open_risks = [risk for risk in risks if risk.status == 'open']
    pending_gates = [gate for gate in gates if gate.status in {'pending', 'blocked'}]
    pending_facts = [fact for fact in facts if fact.status != 'verified']

    if any(gate.status == 'blocked' for gate in gates) or (neutral_profit is not None and neutral_profit < 0):
        recommendation = 'pause'
    elif open_risks or pending_gates or pending_facts:
        recommendation = 'conditional_advance'
    else:
        recommendation = 'advance'

    if neutral_profit is None and recommendation == 'advance':
        recommendation = 'conditional_advance'

    human_review_questions = []
    if neutral_profit is None:
        human_review_questions.append('请补齐真实财务参数并完成测算，当前无法判断收益与保本人数。')
    if pending_facts:
        human_review_questions.append('请核验解析生成的候选事实是否与原始资料一致。')
    if pending_gates:
        human_review_questions.append('请确认审批、授权、付款或场地方资料是否已经补齐。')
    if open_risks:
        human_review_questions.append('请确认开放风险的缓释措施和责任人。')
    if not human_review_questions:
        human_review_questions.append('请负责人复核分析结论后再形成最终决策。')
    if connected_data and connected_data['pending_count']:
        human_review_questions.append(f"请核验已接入的 {connected_data['pending_count']} 条资料及其来源、日期与适用范围。")
        if recommendation == 'advance':
            recommendation = 'conditional_advance'
    activity = local_activity_context(db, project) if project.type == 'concert' else None
    if activity:
        human_review_questions.append(f"{activity['title']}：{activity['message']}{activity['review']}")
        if activity["status"] == "needs_review" and recommendation == "advance":
            recommendation = "conditional_advance"

    return {
        "project": {
            "id": project.id,
            "name": project.name,
            "city": project.city,
            "artist_name": project.artist_name,
        },
        "version_id": version.id,
        "connected_data": connected_data,
        "local_public_activity": activity,
        "inputs": {
            "facts": {
                "total": len(facts),
                "verified": len([fact for fact in facts if fact.status == 'verified']),
                "pending": len(pending_facts),
            },
            "assumptions": {
                "total": len(assumptions),
                "active": len([item for item in assumptions if item.status == 'active']),
            },
            "risks": {
                "total": len(risks),
                "open": len(open_risks),
            },
            "gates": {
                "total": len(gates),
                "pending": len(pending_gates),
            },
            "evidences": len(evidences),
            "external_data_jobs": {
                "total": len(external_jobs),
                "completed": len([job for job in external_jobs if job.status == 'completed']),
            },
            "finance_status": finance_result.get('status') or 'missing',
            "neutral_profit": neutral_profit,
        },
        "analysis_summary": "已汇总项目版本、财务测算、证据、事实、假设、风险、门禁和外部采集任务，结论仅作为负责人核验前的候选判断。",
        "risk_explanations": [
            {"title": risk.title, "level": risk.level, "mitigation": risk.mitigation}
            for risk in open_risks[:10]
        ],
        "missing_materials": [
            gate.required_evidence or gate.name
            for gate in pending_gates
        ],
        "human_review_questions": human_review_questions,
        "recommendation": recommendation,
        "requires_human_verification": True,
    }

@router.post('/external-data/jobs')
def create_external_data_job(payload: ExternalDataJobIn, db: Session = Depends(get_db),
                             authorization: Optional[str] = Header(default=None),
                             x_tenant_id: Optional[int] = Header(default=None)):
    source = db.query(DataSource).filter_by(id=(payload.parameters or {}).get('data_source_id')).first()
    if payload.provider in SKILL_KEYS or source and source.connector_key in SKILL_KEYS:
        from app.services.auth import resolve_request_context
        ctx = resolve_request_context(db, authorization=authorization or '', tenant_header=x_tenant_id)
        if not source or source.connector_key not in SKILL_KEYS or payload.source_type != 'skill':
            raise HTTPException(400, '内置 Skill 数据源与任务类型不匹配')
        authorize_skill(db, ctx, payload.project_id, source)
        tenant, user = ctx.tenant, ctx.user
    else:
        tenant, user = get_or_create_default_context(db)
    if payload.project_id:
        project = db.query(Project).filter(Project.id == payload.project_id, Project.tenant_id == tenant.id).first()
        if not project:
            raise HTTPException(status_code=404, detail='Project not found')
    source_type = payload.source_type.strip().lower()
    if source_type not in {'web', 'api', 'skill', 'mcp'}:
        raise HTTPException(status_code=400, detail='Invalid external data source type')
    job = ExternalDataJob(
        tenant_id=tenant.id,
        project_id=payload.project_id,
        source_type=source_type,
        provider=(payload.provider or 'mcp').strip().lower(),
        query=payload.query.strip(),
        purpose=payload.purpose or '',
        status='queued',
        parameters=payload.parameters or {},
        result={},
        requested_by=user.id,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return json_ok(serialize_external_data_job(job))

def _serialize_alert(alert: AlertEvent, task: Task | None = None):
    return {
        "id": alert.id,
        "project_id": alert.project_id,
        "rule_id": alert.rule_id,
        "severity": alert.severity,
        "title": alert.title,
        "summary": alert.summary,
        "status": alert.status,
        "context": alert.context or {},
        "task": serialize_task(task) if task else None,
    }

@router.post('/monitoring-rules')
def create_monitoring_rule(payload: MonitoringRuleIn, db: Session = Depends(get_db)):
    tenant, user = get_or_create_default_context(db)
    rule = MonitoringRule(
        tenant_id=tenant.id,
        name=payload.name.strip(),
        rule_type=payload.rule_type.strip().lower(),
        condition_json=payload.condition_json,
        severity_policy=payload.severity_policy,
        notification_policy=payload.notification_policy or {},
        enabled=1 if payload.enabled else 0,
        created_by=user.id,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return json_ok({
        "id": rule.id,
        "name": rule.name,
        "rule_type": rule.rule_type,
        "condition_json": rule.condition_json,
        "severity_policy": rule.severity_policy,
        "enabled": bool(rule.enabled),
        "version": rule.version,
    })

@router.get('/monitoring-rules')
def list_monitoring_rules(db: Session = Depends(get_db)):
    tenant_id = get_default_tenant_id(db)
    rules = db.query(MonitoringRule).filter(MonitoringRule.tenant_id == tenant_id).order_by(MonitoringRule.id.desc()).all()
    return json_ok([
        {
            "id": rule.id,
            "name": rule.name,
            "rule_type": rule.rule_type,
            "condition_json": rule.condition_json or {},
            "severity_policy": rule.severity_policy,
            "enabled": bool(rule.enabled),
            "version": rule.version,
        }
        for rule in rules
    ])

@router.post('/monitoring-rules/{rule_id}/evaluate')
def evaluate_monitoring_rule(rule_id: int, project_id: int, db: Session = Depends(get_db)):
    tenant, user = get_or_create_default_context(db)
    rule = db.query(MonitoringRule).filter(
        MonitoringRule.id == rule_id,
        MonitoringRule.tenant_id == tenant.id,
        MonitoringRule.enabled == 1,
    ).first()
    if not rule:
        raise HTTPException(status_code=404, detail='Monitoring rule not found')
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == tenant.id).first()
    if not project:
        raise HTTPException(status_code=404, detail='Project not found')
    condition = rule.condition_json or {}
    metric_key = (condition.get('metric_key') or '').strip().lower()
    operator = condition.get('operator')
    threshold = condition.get('threshold')
    record = db.query(DataRecord).join(DataAsset, DataRecord.asset_id == DataAsset.id).filter(
        DataRecord.tenant_id == tenant.id,
        DataAsset.project_id == project.id,
        DataRecord.metric_key == metric_key,
    ).order_by(DataRecord.id.desc()).first()
    if not record:
        return json_ok({"created": False, "reason": "No matching data record"})
    value = (record.value_json or {}).get('value')
    if not isinstance(value, (int, float)) or operator != 'gt' or not isinstance(threshold, (int, float)) or value <= threshold:
        return json_ok({"created": False, "reason": "Rule condition not met"})
    dedupe_key = f"rule:{rule.id}:project:{project.id}:record:{record.id}"
    alert = db.query(AlertEvent).filter(
        AlertEvent.tenant_id == tenant.id,
        AlertEvent.dedupe_key == dedupe_key,
    ).first()
    if alert:
        task = db.query(Task).filter(Task.project_id == project.id, Task.title == '核验售票数据').first()
        return json_ok({"created": False, "alert": _serialize_alert(alert, task)})
    alert = AlertEvent(
        tenant_id=tenant.id,
        project_id=project.id,
        rule_id=rule.id,
        business_key=dedupe_key,
        severity=rule.severity_policy,
        title=rule.name,
        summary=f"{metric_key} 当前值 {value} 超过阈值 {threshold}",
        context={"metric_key": metric_key, "value": value, "threshold": threshold},
        source_record_ids=[record.id],
        dedupe_key=dedupe_key,
    )
    db.add(alert)
    db.flush()
    notification = Notification(
        tenant_id=tenant.id,
        user_id=user.id,
        business_key=f"alert:{alert.id}",
        notification_type='alert',
        title=alert.title,
        content=alert.summary,
        context={"alert_id": alert.id},
    )
    task = None
    if condition.get('task_type') == 'verify_ticketing':
        task = Task(
            project_id=project.id,
            assignee_id=user.id,
            title='核验售票数据',
            description=alert.summary,
        )
        db.add(task)
    db.add(notification)
    db.commit()
    db.refresh(alert)
    if task:
        db.refresh(task)
    return json_ok({"created": True, "alert": _serialize_alert(alert, task)})

@router.get('/alerts')
def list_alerts(
    project_id: Optional[int] = None,
    status: Optional[str] = None,
    severity: Optional[str] = None,
    db: Session = Depends(get_db),
):
    tenant_id = get_default_tenant_id(db)
    query = db.query(AlertEvent).filter(AlertEvent.tenant_id == tenant_id)
    if project_id:
        query = query.filter(AlertEvent.project_id == project_id)
    if status:
        query = query.filter(AlertEvent.status == status)
    if severity:
        query = query.filter(AlertEvent.severity == severity)
    return json_ok([_serialize_alert(alert) for alert in query.order_by(AlertEvent.id.desc()).all()])

def _update_alert_status(alert_id: int, status: str, db: Session):
    tenant_id = get_default_tenant_id(db)
    alert = db.query(AlertEvent).filter(
        AlertEvent.id == alert_id,
        AlertEvent.tenant_id == tenant_id,
    ).first()
    if not alert:
        raise HTTPException(status_code=404, detail='Alert not found')
    if alert.status != 'resolved':
        alert.status = status
        if status == 'resolved':
            alert.resolved_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(alert)
    data = _serialize_alert(alert)
    data["resolved_at"] = alert.resolved_at.isoformat() if alert.resolved_at else None
    return json_ok(data)

@router.post('/alerts/{alert_id}/acknowledge')
def acknowledge_alert(alert_id: int, db: Session = Depends(get_db)):
    return _update_alert_status(alert_id, 'acknowledged', db)

@router.post('/alerts/{alert_id}/resolve')
def resolve_alert(alert_id: int, db: Session = Depends(get_db)):
    return _update_alert_status(alert_id, 'resolved', db)

@router.get('/external-data/jobs')
def list_external_data_jobs(project_id: Optional[int] = None, db: Session = Depends(get_db),
                            authorization: Optional[str] = Header(default=None),
                            x_tenant_id: Optional[str] = Header(default=None)):
    from app.services.auth import resolve_request_context
    ctx = resolve_request_context(db, authorization=authorization, tenant_header=x_tenant_id) if authorization else None
    tenant_id = ctx.tenant.id if ctx else get_default_tenant_id(db)
    query = db.query(ExternalDataJob).filter(ExternalDataJob.tenant_id == tenant_id)
    if project_id:
        query = query.filter(ExternalDataJob.project_id == project_id)
    jobs = query.order_by(ExternalDataJob.id.desc()).all()
    visible = []
    for job in jobs:
        source = db.query(DataSource).filter_by(id=(job.parameters or {}).get('data_source_id')).first()
        if job.provider in SKILL_KEYS or source and source.connector_key in SKILL_KEYS:
            if not ctx:
                continue
            try:
                _skill_job_access(db, ctx, job, source)
            except HTTPException:
                continue
        visible.append(serialize_external_data_job(job))
    return json_ok(visible)


def _skill_job_access(db, ctx, job, source):
    if (ctx.tenant.id != job.tenant_id or job.requested_by != ctx.user.id
            or not source or source.connector_key not in SKILL_KEYS or source.status != 'active'):
        raise HTTPException(403, '请使用自己的账号执行已激活的 Skill')
    authorize_skill(db, ctx, job.project_id, source)
    # A source role change after execution must not expose stored excerpts.
    from app.services.project_data import snapshot_access
    value = (((job.result or {}).get('asset') or {}).get('records') or [{}])[0].get('value_json') or {}
    refs = value.get('references') or []
    for ref in refs:
        if 'source_id' in ref:
            origin = db.query(DataSource).filter_by(id=ref['source_id'], tenant_id=ctx.tenant.id).first()
            if not origin or origin.status in {'disabled', 'inactive', 'revoked'}:
                raise HTTPException(403, 'Skill 结果引用的数据源已撤回')
    snapshot_access(db, ctx, {'project_id': job.project_id,
                             'sources': [{'source_id': r['source_id']} for r in refs if 'source_id' in r]})

@router.get('/external-data/jobs/{job_id}')
def get_external_data_job(job_id: int, db: Session = Depends(get_db),
                          authorization: Optional[str] = Header(default=None),
                          x_tenant_id: Optional[str] = Header(default=None)):
    from app.services.auth import resolve_request_context
    ctx = resolve_request_context(db, authorization=authorization, tenant_header=x_tenant_id) if authorization else None
    tenant_id = ctx.tenant.id if ctx else get_default_tenant_id(db)
    job = db.query(ExternalDataJob).filter(ExternalDataJob.id == job_id, ExternalDataJob.tenant_id == tenant_id).first()
    if not job:
        raise HTTPException(status_code=404, detail='External data job not found')
    source = db.query(DataSource).filter_by(id=(job.parameters or {}).get('data_source_id')).first()
    if job.provider in SKILL_KEYS or source and source.connector_key in SKILL_KEYS:
        if not ctx:
            raise HTTPException(401, '登录后查看 Skill 结果')
        _skill_job_access(db, ctx, job, source)
    return json_ok(serialize_external_data_job(job))

@router.post('/external-data/jobs/{job_id}/run')
def run_external_data_job(job_id: int, db: Session = Depends(get_db),
                          authorization: Optional[str] = Header(default=None),
                          x_tenant_id: Optional[str] = Header(default=None)):
    from app.services.auth import resolve_request_context
    tenant_id = (resolve_request_context(db, authorization=authorization, tenant_header=x_tenant_id).tenant.id
                 if authorization else get_default_tenant_id(db))
    return _run_external_data_job(job_id, db, tenant_id, authorization, x_tenant_id)


def _run_external_data_job(job_id, db, tenant_id, authorization=None, x_tenant_id=None):
    job = db.query(ExternalDataJob).filter(ExternalDataJob.id == job_id, ExternalDataJob.tenant_id == tenant_id).first()
    if not job:
        raise HTTPException(status_code=404, detail='External data job not found')
    ctx = None
    skill_source = db.query(DataSource).filter_by(id=(job.parameters or {}).get('data_source_id')).first()
    if job.provider in SKILL_KEYS or skill_source and skill_source.connector_key in SKILL_KEYS:
        from app.services.auth import resolve_request_context
        ctx = resolve_request_context(db, authorization=authorization or '', tenant_header=x_tenant_id)
        if ctx.tenant.id != job.tenant_id or not skill_source or skill_source.connector_key not in SKILL_KEYS:
            raise HTTPException(403, 'Skill context access denied')
        _skill_job_access(db, ctx, job, skill_source)
    # The new paid search requires a valid session and project management duty.
    search_source = db.query(DataSource).filter(
        DataSource.id == (job.parameters or {}).get('data_source_id'),
        DataSource.connector_key == 'volcengine_search',
    ).first()
    if job.provider == 'volcengine_search' or search_source:
        from app.services.auth import resolve_request_context
        from app.services.collaboration import project_access
        ctx = resolve_request_context(db, authorization=authorization or '', tenant_header=x_tenant_id)
        if ctx.tenant.id != job.tenant_id:
            raise HTTPException(403, 'Tenant access denied')
        if ctx.user.group_code != 'root':
            if not job.project_id:
                raise HTTPException(403, 'Project management permission is required')
            project_access(db, ctx, job.project_id, duty='manage')
    if job.status == 'completed':
        return json_ok(serialize_external_data_job(job))
    data_source_id = (job.parameters or {}).get('data_source_id')
    source = None
    if not job.project_id:
        job.status = 'blocked'
        job.error_message = 'Project is required'
        job.result = {
            "reason": job.error_message,
            "network_called": False,
        }
        db.commit()
        db.refresh(job)
        return json_ok(serialize_external_data_job(job))
    if not data_source_id:
        job.status = 'blocked'
        job.error_message = 'Data source is required'
        job.result = {
            "reason": job.error_message,
            "network_called": False,
        }
        db.commit()
        db.refresh(job)
        return json_ok(serialize_external_data_job(job))
    if data_source_id:
        source = db.query(DataSource).filter(
            DataSource.id == data_source_id,
            DataSource.tenant_id == tenant_id,
        ).first()
        if not source:
            job.status = 'blocked'
            job.error_message = 'Data source is required'
            job.result = {
                "data_source_id": data_source_id,
                "reason": job.error_message,
                "network_called": False,
            }
            db.commit()
            db.refresh(job)
            return json_ok(serialize_external_data_job(job))
        definition = db.query(ConnectorDefinition).filter(
            ConnectorDefinition.id == source.definition_id,
        ).first() if source.definition_id else None
        can_fetch, reason = connector_health(source)
        is_runtime_connector = (
            source.connector_key in {
                'agent_api', 'custom_rest_api', 'mcp_web', 'custom_mcp',
            }
            or source.source_kind == 'skill'
        )
        if source.connector_key in {'douyin_bing_search', 'weibo_topic_search'}:
            reason = connector_runtime.execution_block_reason(
                source, definition, job.parameters or {},
            )
            can_fetch = not reason
        if is_runtime_connector:
            reason = connector_runtime.execution_block_reason(
                source,
                definition,
                job.parameters or {},
            )
            can_fetch = not reason
        if not can_fetch:
            job.status = 'blocked'
            job.error_message = reason
            job.result = {
                "data_source_id": source.id,
                "connector_key": source.connector_key,
                "reason": reason,
                "network_called": False,
            }
            db.commit()
            db.refresh(job)
            return json_ok(serialize_external_data_job(job))
        if (
            not is_runtime_connector
            and
            connector_integration.is_managed_connector(source.connector_key)
            and not connector_integration.connector_credential_is_configured(source.connector_key, source.credential_ref)
        ):
            job.status = 'blocked'
            job.error_message = 'Connector credential is not configured'
            job.result = {
                "data_source_id": source.id,
                "connector_key": source.connector_key,
                "reason": job.error_message,
                "network_called": False,
            }
            db.commit()
            db.refresh(job)
            return json_ok(serialize_external_data_job(job))
        if (
            source.connector_key not in {'amap', 'qweather', 'baidu_search', 'volcengine_search', 'douyin_bing_search', 'weibo_topic_search'}
            and not is_runtime_connector
        ):
            job.status = 'blocked'
            job.error_message = 'Connector is not executable'
            job.result = {
                "data_source_id": source.id,
                "connector_key": source.connector_key,
                "reason": job.error_message,
                "network_called": False,
            }
            db.commit()
            db.refresh(job)
            return json_ok(serialize_external_data_job(job))
    if source and source.connector_key in {'baidu_search', 'volcengine_search'} | SKILL_KEYS:
        # Serialize imports per registration to prevent concurrent duplicate writes.
        source = db.query(DataSource).filter(
            DataSource.id == source.id, DataSource.tenant_id == tenant_id,
        ).populate_existing().with_for_update().one()
        if source.connector_key in SKILL_KEYS:
            authorize_skill(db, ctx, job.project_id, source)
            if source.status != 'active':
                raise HTTPException(403, 'Skill 数据源已停用或尚未激活')
        job = db.query(ExternalDataJob).filter(
            ExternalDataJob.id == job.id,
        ).populate_existing().with_for_update().one()
        if job.status == 'completed':
            db.commit()
            return json_ok(serialize_external_data_job(job))
    job.status = 'running'
    job.started_at = datetime.now(timezone.utc)
    if source:
        try:
            if source.connector_key == 'douyin_bing_search':
                connector_payload = douyin_mcp.fetch_bing_search(
                    job.parameters or {},
                )
            elif source.connector_key == 'weibo_topic_search':
                connector_payload = weibo_api.search_topics(
                    job.parameters or {},
                )
            elif source.connector_key in {'amap', 'qweather', 'baidu_search', 'volcengine_search'}:
                credential = connector_integration.resolve_connector_credential(
                    source.connector_key,
                    source.credential_ref,
                )
                if source.connector_key == 'amap':
                    connector_payload = connector_integration.fetch_amap_venue_search(
                        credential,
                        job.parameters or {},
                        connector_integration.requests.get,
                    )
                elif source.connector_key in {'baidu_search', 'volcengine_search'}:
                    project = db.query(Project).filter(
                        Project.id == job.project_id,
                        Project.tenant_id == tenant_id,
                    ).first()
                    parameters = job.parameters or {}
                    fetch_search = (fetch_volcengine_search if source.connector_key == 'volcengine_search'
                                    else fetch_baidu_search)
                    search_parameters = {
                        **(source.scope_config or {}),
                        **parameters,
                        "query": parameters.get("query") or job.query,
                        "artist": parameters.get("artist") or (project.artist_name if project else ""),
                        "city": parameters.get("city") or (project.city if project else ""),
                        "performance": parameters.get("performance") or (project.schedule if project else ""),
                    }
                    if job.purpose == 'public_collection' and project:
                        allowed_projects = (source.scope_config or {}).get('project_ids')
                        if allowed_projects and project.id not in allowed_projects:
                            raise ValueError('Search source outside project scope')
                        connector_payload = fetch_keyword_matches(
                            fetch_search, credential, search_parameters, project_search_keywords(project),
                        )
                    else:
                        connector_payload = fetch_search(credential, search_parameters)
                else:
                    connector_payload = connector_integration.fetch_qweather_daily_forecast(
                        credential,
                        job.parameters or {},
                        connector_integration.requests.get,
                    )
            else:
                project = db.query(Project).filter(
                    Project.id == job.project_id,
                    Project.tenant_id == tenant_id,
                ).first() if job.project_id else None
                raw_result = connector_runtime.execute_registration(
                    source,
                    definition,
                    project,
                    job.parameters or {},
                    db=db, ctx=ctx,
                )
                value = raw_result if isinstance(raw_result, dict) else {
                    "value": raw_result,
                }
                connector_payload = {
                    "asset_type": "connector_result",
                    "source_uri": (
                        (job.parameters or {}).get("url")
                        if source.connector_key in {'mcp_web', 'custom_mcp'}
                        else (source.scope_config or {}).get("endpoint", "")
                    ),
                    "operation": (
                        (source.scope_config or {}).get("tool", "read")
                        if source.connector_key in {'mcp_web', 'custom_mcp'}
                        else "read"
                    ),
                    "raw_payload": value,
                    "records": [{
                        "entity_type": "project" if project else "tenant",
                        "entity_id": str(project.id if project else tenant_id),
                        "metric_key": "connector_result",
                        "value_json": value,
                        "confidence": 0 if source.connector_key in SKILL_KEYS else 70,
                        "record_status": "needs_review",
                    }],
                }
        except Exception:
            job.status = 'failed'
            job.error_message = 'Connector request failed'
            job.result = {
                "data_source_id": source.id,
                "connector_key": source.connector_key,
                "network_called": source.connector_key not in SKILL_KEYS,
            }
            db.commit()
            db.refresh(job)
            return json_ok(serialize_external_data_job(job))
        raw_payload = connector_payload.pop("raw_payload")
        content_hash = hashlib.sha256(
            json.dumps(raw_payload, ensure_ascii=False, sort_keys=True).encode("utf-8")
        ).hexdigest()
        asset_query = db.query(DataAsset).filter(
            DataAsset.tenant_id == tenant_id,
            DataAsset.project_id == job.project_id,
            DataAsset.data_source_id == source.id,
            DataAsset.content_hash == content_hash,
        )
        if source.connector_key in {'baidu_search', 'volcengine_search'} | SKILL_KEYS:
            asset_query = asset_query.with_for_update()
        asset = asset_query.first()
        if asset:
            records_query = db.query(DataRecord).filter(
                DataRecord.asset_id == asset.id,
            )
            if source.connector_key in {'baidu_search', 'volcengine_search'} | SKILL_KEYS:
                records_query = records_query.with_for_update()
            records = records_query.order_by(DataRecord.id).all()
        else:
            asset = DataAsset(
                tenant_id=tenant_id,
                project_id=job.project_id,
                data_source_id=source.id,
                asset_type=connector_payload["asset_type"],
                source_uri=connector_payload["source_uri"],
                content_hash=content_hash,
                visibility='project',
                status=connector_payload.get("status", 'parsed'),
                raw_payload_ref=f"connector://{source.connector_key}/jobs/{job.id}",
                created_by=job.requested_by,
            )
            db.add(asset)
            db.flush()
            record_items = connector_payload["records"]
            if source.connector_key in {'baidu_search', 'volcengine_search'}:
                existing_hashes = {
                    (record.lineage or {}).get("reference_hash")
                    for record in db.query(DataRecord).join(
                        DataAsset, DataRecord.asset_id == DataAsset.id,
                    ).filter(
                        DataAsset.tenant_id == tenant_id,
                        DataAsset.project_id == job.project_id,
                        DataAsset.data_source_id == source.id,
                    ).with_for_update()
                }
                record_items = [
                    item for item in record_items
                    if item["lineage"]["reference_hash"] not in existing_hashes
                ]
            records = [
                DataRecord(
                    tenant_id=tenant_id,
                    asset_id=asset.id,
                    entity_type=item["entity_type"],
                    entity_id=item["entity_id"],
                    metric_key=item["metric_key"],
                    value_json=item["value_json"],
                    confidence=item["confidence"],
                    record_status=item.get("record_status", 'observed'),
                    lineage={
                        "connector_key": source.connector_key,
                        "operation": connector_payload["operation"],
                        "source_id": source.id,
                        **({"requested_by": job.requested_by} if source.connector_key in SKILL_KEYS else {}),
                        **item.get("lineage", {}),
                    },
                )
                for item in record_items
            ]
            db.add_all(records)
            db.flush()
        source_label = f"connector-source:{source.id}"
        evidence_query = db.query(Evidence).filter(
            Evidence.project_id == job.project_id, Evidence.source == source_label,
        )
        if source.connector_key in {'baidu_search', 'volcengine_search'} | SKILL_KEYS:
            evidence_query = evidence_query.with_for_update()
        evidence = next((
            item for item in evidence_query
            if (item.meta or {}).get("content_hash") == content_hash
        ), None)
        if not evidence:
            evidence = Evidence(
                project_id=job.project_id,
                name=f"{source.name}采集结果"[:255],
                file_url=f"connector://{source.connector_key}/assets/{asset.id}",
                evidence_type="connector_result",
                source=source_label,
                status="needs_review",
                uploaded_by=job.requested_by,
                meta={
                    "asset_id": asset.id,
                    "content_hash": content_hash,
                    "connector_key": source.connector_key,
                    "operation": connector_payload["operation"],
                    "requires_human_verification": True,
                    **({"skill_job_id": job.id} if source.connector_key in SKILL_KEYS else {}),
                    **({"query": (job.parameters or {}).get("query") or job.query,
                        "references": [
                            item["value_json"] for item in connector_payload["records"]
                        ]} if source.connector_key in {'baidu_search', 'volcengine_search'} else {}),
                },
            )
            db.add(evidence)
            db.flush()
        job.result = {
            "data_source_id": source.id,
            "connector_key": source.connector_key,
            "network_called": source.connector_key not in SKILL_KEYS,
            "asset": serialize_data_asset(asset, records),
            "evidence_id": evidence.id,
            "item_count": len(records),
            **({"search_summary": connector_payload.get('search_summary', ''),
                "summary_status": "needs_review", "usage": connector_payload.get('usage', {})}
               if source.connector_key == 'volcengine_search' else {}),
            **({"reference_count": len(connector_payload["records"])}
               if source.connector_key in {'baidu_search', 'volcengine_search'} else {}),
            **({"search_coverage": connector_payload["search_coverage"]}
               if "search_coverage" in connector_payload else {}),
            "requires_human_verification": True,
        }
        job.status = 'completed'
        job.completed_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(job)
        return json_ok(serialize_external_data_job(job))

@router.post('/projects/{project_id}/analysis-jobs')
def create_project_analysis_job(project_id: int, payload: ProjectAnalysisJobIn, db: Session = Depends(get_db),
                                authorization: Optional[str] = Header(default=None),
                                x_tenant_id: Optional[str] = Header(default=None)):
    readings = []
    if payload.reads or payload.use_ai or authorization:
        context, project = live_analysis.context_for_project(db, authorization, x_tenant_id, project_id)
        tenant, user = context.tenant, context.user
    else:
        tenant, user = get_or_create_default_context(db)
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == tenant.id).first()
    if not project:
        raise HTTPException(status_code=404, detail='Project not found')
    version_id = payload.version_id or project.current_version_id
    version = db.query(ProjectVersion).filter(
        ProjectVersion.id == version_id,
        ProjectVersion.project_id == project.id,
    ).first()
    if not version:
        raise HTTPException(status_code=404, detail='Project version not found')
    if payload.reads:
        readings = live_analysis.collect(db, context, project, payload.reads)

    job = ProjectAnalysisJob(
        tenant_id=tenant.id,
        project_id=project.id,
        version_id=version.id,
        purpose=payload.purpose or '',
        status='running',
        parameters={**(payload.parameters or {}), "reads": [item.model_dump() for item in payload.reads], "use_ai": payload.use_ai},
        result={},
        requested_by=user.id,
        started_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.flush()
    connected_data = build_project_data(db, context, project) if authorization else None
    job.result = build_project_analysis_result(db, project, version, connected_data)
    if payload.reads:
        job.result = {**job.result, "live_readings": readings,
                      "human_review_questions": [*job.result["human_review_questions"],
                          "请核验实时网页／API 来源的适用范围、读取时间与原始内容；失败来源需补充。"]}
    if payload.use_ai:
        answer, mode, warning = live_analysis.synthesize(project, payload.purpose or '综合研判项目是否具备推进条件',
            readings + (data_readings(connected_data) if connected_data else []), job.result['analysis_summary'],
            {**live_analysis.decision_context(db, context, project, version),
             'local_public_activity': job.result['local_public_activity']})
        job.result = {**job.result, 'model_analysis': answer, 'answer_mode': mode, 'warning': warning}
    job.status = 'completed'
    job.completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(job)
    if authorization:
        from app.services import report_suites
        try:
            with db.begin_nested():
                suite = report_suites.create(db, context, project, version, job)
                summary = report_suites.serialize(suite)
            job.result = {**job.result, 'report_suite': summary}
        except HTTPException as error:
            job.result = {**job.result, 'report_suite': {'status': 'unavailable',
                          'message': error.detail if error.status_code == 403 else '报告生成失败，请重新分析'}}
        except Exception:
            import logging
            logging.getLogger(__name__).exception('Automatic report suite generation failed for analysis %s', job.id)
            job.result = {**job.result, 'report_suite': {'status': 'failed', 'message': '报告生成失败，请重新分析'}}
        db.commit()
        db.refresh(job)
    return json_ok(serialize_project_analysis_job(job))

@router.get('/projects/{project_id}/analysis-jobs/{job_id}')
def get_project_analysis_job(project_id: int, job_id: int, db: Session = Depends(get_db),
                             authorization: Optional[str] = Header(default=None),
                             x_tenant_id: Optional[str] = Header(default=None)):
    if authorization:
        from app.services.auth import resolve_request_context
        tenant_id = resolve_request_context(db, authorization=authorization, tenant_header=x_tenant_id).tenant.id
    else:
        tenant_id = get_default_tenant_id(db)
    job = db.query(ProjectAnalysisJob).filter(
        ProjectAnalysisJob.id == job_id,
        ProjectAnalysisJob.project_id == project_id,
        ProjectAnalysisJob.tenant_id == tenant_id,
    ).first()
    if not job:
        raise HTTPException(status_code=404, detail='Project analysis job not found')
    if (job.result or {}).get('report_suite', {}).get('id'):
        from app.services import report_suites
        context, _ = live_analysis.context_for_project(db, authorization, x_tenant_id, project_id)
        report_suites.get(db, context, project_id, job.result['report_suite']['id'])
    if (job.parameters or {}).get("reads") or (job.parameters or {}).get('use_ai') or (job.result or {}).get('connected_data'):
        context, _ = live_analysis.context_for_project(db, authorization, x_tenant_id, project_id)
        if (job.parameters or {}).get('use_ai') and job.requested_by != context.user.id:
            raise HTTPException(403, '请使用自己的账号重新生成研判，当前结果包含请求人的授权资料')
    return json_ok(serialize_project_analysis_job(job))

@router.post('/agent/chat')
def agent_chat(payload: AgentChatIn, db: Session = Depends(get_db),
               authorization: Optional[str] = Header(default=None),
               x_tenant_id: Optional[str] = Header(default=None)):
    live_context = None
    if payload.reads or payload.use_ai or (authorization and payload.project_id):
        live_context, _ = live_analysis.context_for_project(db, authorization, x_tenant_id, payload.project_id)
        tenant_id = live_context.tenant.id
    else:
        tenant_id = get_default_tenant_id(db)
    project = None
    if payload.project_id:
        project = db.query(Project).filter(Project.id == payload.project_id, Project.tenant_id == tenant_id).first()
        if not project:
            raise HTTPException(status_code=404, detail='Project not found')
    if project:
        risks = db.query(Risk).filter(Risk.project_id == project.id).all()
        gates = db.query(Gate).filter(Gate.project_id == project.id).all()
        answer = (
            f"{project.name} 当前状态为 {project.status}。"
            f"建议优先推进 {gates[0].name if gates else '项目关卡确认'}，"
            f"同时关注 {risks[0].title if risks else '成本、审批和履约风险'}。"
        )
    else:
        answer = "请先选择项目，我可以基于项目版本、财务测算、事实证据和风险给出下一步建议。"
    readings = live_analysis.collect(db, live_context, project, payload.reads) if payload.reads else []
    connected_data = build_project_data(db, live_context, project) if live_context and project else None
    activity = local_activity_context(db, project) if live_context and project.type == 'concert' else None
    if activity:
        answer += f"\n\n{activity['title']}：{activity['message']}{activity['review']}"
    if connected_data:
        answer += f"\n\n已接入资料：{connected_data['source_count']} 个来源、{connected_data['record_count']} 条适用记录，其中 {connected_data['pending_count']} 条待核验。"
        for source in connected_data['sources']:
            answer += f"\n- {source['source_name']}：{source['record_count']} 条，指标 " + '、'.join(source['metrics'])
            if source['topic_record_counts']:
                answer += '；涉及 ' + '、'.join(source['topic_record_counts'])
            for excerpt in source['excerpts']:
                answer += '\n  ' + excerpt['content']
        if connected_data['pending_count']:
            answer += '\n下一步：核验上述资料的来源、日期与适用范围，再补充项目参数。'
    if readings:
        answer += "\n\n实时读取依据（待人工核验）：\n" + "\n".join(
            f"[{i + 1}] {item['source_name']}：{item.get('excerpt') if item['status'] == 'completed' else item['error']}"
            for i, item in enumerate(readings))
        answer += "\n\n请核验来源、统计口径与适用日期，读取内容不自动更新财务参数或通过审批。"
    mode, warning = "rules", ""
    if payload.use_ai:
        answer, mode, warning = live_analysis.synthesize(project, payload.message,
            readings + (data_readings(connected_data) if connected_data else []), answer,
            {**live_analysis.decision_context(db, live_context, project), 'local_public_activity': activity})
    return json_ok({"answer": answer, "message": payload.message, "project_id": payload.project_id,
                    "readings": readings, "answer_mode": mode, "warning": warning,
                    "connected_data": connected_data,
                    "local_public_activity": activity,
                    "requires_human_verification": True})


@router.get('/projects/{project_id}/data-context')
def project_data_context(project_id: int, include_draft_candidates: bool = False, db: Session = Depends(get_db),
                         authorization: Optional[str] = Header(default=None),
                         x_tenant_id: Optional[str] = Header(default=None)):
    context, project = live_analysis.context_for_project(db, authorization, x_tenant_id, project_id)
    return json_ok(build_project_data(db, context, project, include_draft_candidates=include_draft_candidates))


@router.get('/agent/sources')
def agent_sources(project_id: int, db: Session = Depends(get_db),
                  authorization: Optional[str] = Header(default=None),
                  x_tenant_id: Optional[str] = Header(default=None)):
    context, project = live_analysis.context_for_project(db, authorization, x_tenant_id, project_id)
    return json_ok(live_analysis.catalog(db, context, project))

@router.get('/cases/search')
def search_cases(q: Optional[str] = None, db: Session = Depends(get_db)):
    tenant_id = get_default_tenant_id(db)
    query = db.query(Project).filter(Project.tenant_id == tenant_id)
    if q:
        like = f"%{q}%"
        query = query.filter(
            (Project.name.like(like)) |
            (Project.artist_name.like(like)) |
            (Project.city.like(like)) |
            (Project.venue.like(like))
        )
    projects = query.order_by(Project.id.desc()).limit(20).all()
    return json_ok([
        {
            "project_id": project.id,
            "name": project.name,
            "artist_name": project.artist_name,
            "city": project.city,
            "venue": project.venue,
            "status": project.status,
            "current_version_id": project.current_version_id,
        }
        for project in projects
    ])
