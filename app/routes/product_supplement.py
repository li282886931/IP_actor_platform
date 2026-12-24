"""Versioned supplement inputs and immutable calculations, with server-side field visibility."""
import hashlib
import json
from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from app.core.responses import json_ok
from app.database import get_db
from app.models import Artist, DecisionReport, ProjectWorkEvent, Task
from app.routes.decision_platform import context, proof, require_role, get_rule
from app.schemas.product_supplement import ConfigIn, AssessIn, DispatchIn, TicketScenarioIn, VerifyIn
from app.services.collaboration import history, mutate, project_access, serialize, member
from app.services.product_supplement import assess, catalog, collect_sources, finance
from app.services.project_data import build_project_data

router = APIRouter()
READ_ROLES = {'Organizer', 'Investor', 'Brand', 'Government', 'Artist'}


def event(db, ctx, project_id, row_id, kind):
    row = db.query(ProjectWorkEvent).filter_by(id=row_id, project_id=project_id,
                tenant_id=ctx.tenant.id, event_type=f'supplement_{kind}').first()
    if not row:
        raise HTTPException(404, '补充记录不存在')
    return row


def save(db, ctx, project_id, kind, payload):
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    key = f'supplement:{project_id}:{kind}:{digest}'
    old = db.query(ProjectWorkEvent).filter_by(tenant_id=ctx.tenant.id, idempotency_key=key).first()
    if old:
        return serialize(old)
    row = ProjectWorkEvent(tenant_id=ctx.tenant.id, project_id=project_id, event_type=f'supplement_{kind}',
                           business_key=key, idempotency_key=key, status='recorded', payload=payload)
    db.add(row)
    db.flush()
    history(db, ctx, 'product_supplement', row.id, 'create', {}, serialize(row))
    return serialize(row)


def validate_source(db, project_id, source, as_of):
    if date.fromisoformat(source['statistical_date']) > as_of:
        raise HTTPException(422, '来源统计日期不得晚于本次测算日期')
    proof(db, project_id, source['evidence_ids'], verified=source['status'] == 'verified',
          required=source['status'] == 'verified')
    if source['tier'] == 'third' and source['status'] == 'verified':
        raise HTTPException(422, '媒体与巡演资料须保持待核验；请用一手或二手凭证交叉核验')


@router.get('/projects/{project_id}/ticket-scenarios')
def latest_ticket_scenario(project_id: int, db=Depends(get_db), ctx=Depends(context)):
    require_role(ctx, {'Organizer'})
    project_access(db, ctx, project_id, duty='finance')
    row = db.query(ProjectWorkEvent).filter_by(project_id=project_id, tenant_id=ctx.tenant.id,
        event_type='supplement_ticket_scenario').order_by(ProjectWorkEvent.id.desc()).first()
    return json_ok(serialize(row) if row else None)


@router.post('/projects/{project_id}/ticket-scenarios')
def ticket_scenario(project_id: int, body: TicketScenarioIn, persist: bool = False,
                    db=Depends(get_db), ctx=Depends(context)):
    require_role(ctx, {'Organizer'})
    project_access(db, ctx, project_id, duty='finance')
    if persist:
        project_access(db, ctx, project_id, duty='manage')
    inputs = body.model_dump(exclude={'request_key'}, mode='json')
    result = finance(inputs, {'net_ticket_rate': body.net_ticket_rate}, require_sources=False)
    payload = {'inputs': inputs, 'result': result, 'verification_status': 'pending'}
    if not persist:
        return json_ok(payload)
    return json_ok(mutate(db, ctx, f'supplement/{project_id}/ticket-scenarios', body,
                          lambda: save(db, ctx, project_id, 'ticket_scenario', payload)))


@router.get('/projects/{project_id}/supplement')
def workspace(project_id: int, db=Depends(get_db), ctx=Depends(context)):
    require_role(ctx, READ_ROLES)
    project_access(db, ctx, project_id, duty='finance' if ctx.user.group_code in {'Organizer', 'Investor'} else 'collaborate')
    base = db.query(ProjectWorkEvent).filter_by(tenant_id=ctx.tenant.id, project_id=project_id)
    kinds = ('config', 'assessment', 'review') if ctx.user.group_code == 'Organizer' else ('assessment',)
    rows = [row for kind in kinds for row in base.filter_by(event_type=f'supplement_{kind}')
            .order_by(ProjectWorkEvent.id.desc()).limit(100).all()]
    if ctx.user.group_code == 'Organizer':
        return json_ok({'catalog': catalog(), 'configs': [serialize(r) for r in rows if r.event_type == 'supplement_config'],
                        'assessments': [serialize(r) for r in rows if r.event_type == 'supplement_assessment'],
                        'reviews': [serialize(r) for r in rows if r.event_type == 'supplement_review'], 'visibility': 'internal'})
    # External roles get a deliberately small allowlist, never raw inputs, weights, rankings or profit.
    return json_ok({'visibility': 'external', 'assessments': [{'id': r.id,
        'formula_version': r.payload['result']['formula_version'],
        'checkpoints': [{k: c[k] for k in ('key', 'label', 'date', 'status')} for c in r.payload['result']['checkpoints']],
        'footnotes': [{k: c['source'][k] for k in ('source', 'source_url', 'caliber', 'statistical_date', 'version', 'status')}
                     for c in r.payload['result']['checkpoints'] if c.get('source') and c['source']['tier'] != 'first' and c['source'].get('source_url')]}
        for r in rows if r.event_type == 'supplement_assessment']})


@router.post('/projects/{project_id}/supplement/config')
def configure(project_id: int, body: ConfigIn, db=Depends(get_db), ctx=Depends(context)):
    require_role(ctx, {'Organizer'})
    project_access(db, ctx, project_id, duty='manage')
    project_access(db, ctx, project_id, duty='finance')
    def operation():
        if body.parent_id:
            event(db, ctx, project_id, body.parent_id, 'config')
        config = body.config.model_dump(mode='json')
        proof(db, project_id, config['evidence_ids'], verified=True, required=True)
        if config['rule_version_id']:
            rule = get_rule(db, ctx, config['rule_version_id'])
            keys = {r['key'] for r in rule.config['conditions']}
            if any(r['rule_key'] not in keys for r in config['rule_actions']):
                raise HTTPException(422, '派单配置引用了该版本不存在的规则')
        for action in config['rule_actions']:
            owner = member(db, ctx, action['owner_id'])
            project_access(db, ctx, project_id, user=owner)
        return save(db, ctx, project_id, 'config', {'config': config, 'parent_id': body.parent_id, 'signed_by': ctx.user.id})
    return json_ok(mutate(db, ctx, f'supplement/{project_id}/config', body, operation))


@router.post('/projects/{project_id}/supplement/assess')
def calculate(project_id: int, body: AssessIn, db=Depends(get_db), ctx=Depends(context)):
    require_role(ctx, {'Organizer'})
    project_access(db, ctx, project_id, duty='manage')
    project_access(db, ctx, project_id, duty='finance')
    def operation():
        config = event(db, ctx, project_id, body.config_id, 'config').payload['config']
        if date.fromisoformat(config['effective_date']) > body.inputs.as_of:
            raise HTTPException(422, '所选配置尚未生效')
        inputs = body.inputs.model_dump(mode='json')
        for source in collect_sources(inputs):
            validate_source(db, project_id, source, body.inputs.as_of)
        for artist in inputs['artists']:
            if not db.get(Artist, artist['artist_id']):
                raise HTTPException(422, '候选艺人须来自真实艺人库')
        rule_report = None
        if inputs['rule_report_id']:
            rule_report = db.query(DecisionReport).filter_by(id=inputs['rule_report_id'], tenant_id=ctx.tenant.id,
                                                          project_id=project_id).first()
            if not rule_report or rule_report.rule_version_id != config['rule_version_id']:
                raise HTTPException(422, '规则报告须属于当前项目及所选规则版本')
            for key in ('total_cost', 'nonrefundable_spend', 'permit_received', 'presale_ratio'):
                if inputs.get(key) is not None and rule_report.inputs.get(key) != inputs[key]:
                    raise HTTPException(422, '关联规则报告的预算或进度与本次输入不一致，请重新生成规则报告')
            rule_report = serialize(rule_report)
        result = assess(inputs, config, rule_report)
        inputs['connected_data'] = build_project_data(db, ctx, project_access(db, ctx, project_id))
        result['connected_data'] = inputs['connected_data']
        result['data_review_required'] = bool(inputs['connected_data']['pending_count'])
        return save(db, ctx, project_id, 'assessment', {'config_id': body.config_id, 'config_snapshot': config,
                    'inputs': inputs, 'result': result, 'created_by': ctx.user.id})
    return json_ok(mutate(db, ctx, f'supplement/{project_id}/assess', body, operation))


@router.post('/projects/{project_id}/supplement/dispatch')
def dispatch(project_id: int, body: DispatchIn, db=Depends(get_db), ctx=Depends(context)):
    require_role(ctx, {'Organizer'})
    project_access(db, ctx, project_id, duty='manage')
    project_access(db, ctx, project_id, duty='finance')
    def operation():
        assessment = event(db, ctx, project_id, body.assessment_id, 'assessment')
        result = assessment.payload['result']
        actions = {a['rule_key']: a for a in result['rule_actions']}
        hits = {h['key'] for h in result['rule_hits']}
        if any(k not in hits or k not in actions for k in body.rule_keys):
            raise HTTPException(422, '仅可为已命中且配置负责人的规则派单')
        if not assessment.payload['config_snapshot'].get('project_category'):
            raise HTTPException(422, '请先确认项目品类并生成新报告')
        tasks = []
        for key in body.rule_keys:
            action = actions[key]
            owner = member(db, ctx, action['owner_id'])
            project_access(db, ctx, project_id, user=owner)
            marker = f'supplement-task:{assessment.id}:{key}'
            old = db.query(ProjectWorkEvent).filter_by(tenant_id=ctx.tenant.id, idempotency_key=marker).first()
            if old:
                tasks.append(old.payload['task_id'])
                continue
            task = Task(project_id=project_id, assignee_id=owner.id, title=f'{key} · {action["action"]}'[:255],
                        due_date=action.get('due_date') or '',
                        description=f'{action["category"]}；补充记录 #{assessment.id}。责任人确认后执行。')
            db.add(task)
            db.flush()
            db.add(ProjectWorkEvent(tenant_id=ctx.tenant.id, project_id=project_id, event_type='supplement_task',
                   business_key=marker, idempotency_key=marker, status='recorded', payload={'task_id': task.id}))
            history(db, ctx, 'task', task.id, 'create', {}, serialize(task))
            tasks.append(task.id)
        return {'task_ids': tasks}
    return json_ok(mutate(db, ctx, f'supplement/{project_id}/dispatch', body, operation))


@router.post('/projects/{project_id}/supplement/verify')
def verify(project_id: int, body: VerifyIn, db=Depends(get_db), ctx=Depends(context)):
    require_role(ctx, {'Organizer'})
    project_access(db, ctx, project_id, duty='manage')
    project_access(db, ctx, project_id, duty='finance')
    def operation():
        record = event(db, ctx, project_id, body.assessment_id, 'assessment')
        if record.payload['result']['status'] != 'ready_for_review':
            raise HTTPException(422, '须先解除否决、补齐参数与核验凭证并处理整改项，再签署结论')
        proof(db, project_id, body.evidence_ids, verified=True, required=True)
        return save(db, ctx, project_id, 'review', {'assessment_id': body.assessment_id, 'note': body.note,
                    'evidence_ids': sorted(set(body.evidence_ids)), 'signed_by': ctx.user.id})
    return json_ok(mutate(db, ctx, f'supplement/{project_id}/verify', body, operation))
