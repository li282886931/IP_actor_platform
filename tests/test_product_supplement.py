from copy import deepcopy
import pytest
from pydantic import ValidationError
from test_collaboration import collaboration
from app.models import Artist, Evidence, ProjectWorkEvent, Task
from app.schemas.product_supplement import Assessment, SupplementConfig, ARTIST_DIMENSIONS, RISK_DIMENSIONS
from app.services.product_supplement import assess


def source(evidence_id=1, status='pending', tier='first'):
    return {'source': '项目票务与财务凭证', 'caliber': '按项目分档口径', 'statistical_date': '2026-12-15',
            'version': '1', 'tier': tier, 'status': status, 'evidence_ids': [evidence_id]}


def config(evidence_id=1):
    return SupplementConfig.model_validate({'name': '已确认口径', 'source': '财务签字单', 'project_category': '个唱', 'effective_date': '2026-12-01',
        'signer': '项目财务', 'rollback_note': '保留历史版本供回退', 'evidence_ids': [evidence_id],
        'tax_mode': 'simple', 'net_ticket_rate': .8504, 'finance_confirmed': True, 'commission_rate': .05,
        'artist_weights': [{'key': key, 'selection': .1, 'finance': .1} for key in ARTIST_DIMENSIONS]}).model_dump(mode='json')


def inputs():
    return Assessment.model_validate({'as_of': '2026-12-15', 'show_date': '2027-04-20', 'total_cost': 10000,
        'gift_cost_in_budget': False, 'ticket_source': source(), 'cost_source': source(), 'gate_source': source(),
        'tickets': [{'name': '普通票', 'price': 100, 'seats': 100, 'gifts': 10,
                     'sales': {'conservative': 20, 'base': 50, 'optimistic': 90}},
                    {'name': '前排票', 'price': 300, 'seats': 100, 'gifts': 0,
                     'sales': {'conservative': 10, 'base': 70, 'optimistic': 100}}],
        'permit_received': True, 'presale_started': False, 'headliner': False, 'venue_level_verified': True,
        'local_occupancy_cap': .7, 'nonrefundable_spend': 2000, 'joint_organizer': False, 'regional_artist': False,
        'risk_scores': [{'key': k, 'score': 10, 'source': source()} for k in RISK_DIMENSIONS],
        'receipts': [{'reference': '到账A', 'kind': 'cash', 'amount': 20000, 'source': source(status='verified')},
                     {'reference': '待核验B', 'kind': 'cash', 'amount': 10000, 'source': source()},
                     {'reference': '置换C', 'kind': 'barter', 'amount': 30000, 'source': source(status='verified')},
                     {'reference': '补贴D', 'kind': 'subsidy', 'amount': 40000, 'source': source(status='verified')}]
        }).model_dump(mode='json')


def test_tier_income_gifts_sponsorship_and_pure_baseline():
    result = assess(inputs(), config())
    finance = result['finance']
    assert finance['gift_face_cost'] == 1000
    assert finance['adjusted_cost'] == 11000
    base = finance['scenarios'][1]
    assert base['gross'] == 26000
    assert base['net'] == 22110.4
    assert base['weighted_price'] == 216.67
    assert base['profit'] == 11110.4
    assert finance['pure_breakeven'] == pytest.approx(11000 / (39000 * .8504))
    assert result['sponsorship']['received_cash'] == 20000
    assert result['sponsorship']['commission'] == 1000
    assert result['sponsorship']['excluded_amount'] == 80000
    assert result['risk']['value'] == 120
    assert [g['value'] for g in result['risk']['groups']] == [30] * 4
    data = inputs(); data['gift_cost_in_budget'] = True
    assert assess(data, config())['finance']['adjusted_cost'] == 10000


@pytest.mark.parametrize('changes,veto', [
    ({'permit_received': False, 'presale_started': True}, 'S_V1'),
    ({'headliner': True, 'venue_level_verified': False}, 'S_V2'),
    ({'local_occupancy_cap': .1}, 'S_V3'),
    ({'nonrefundable_spend': 4000, 'joint_organizer': False}, 'S_V4'),
    ({'regional_artist': True, 'regional_application_lead_days': 19}, 'S_V5'),
])
def test_five_vetoes_override_full_score(changes, veto):
    data = inputs(); data.update(changes)
    result = assess(data, config())
    assert result['status'] == 'vetoed'
    assert veto in result['vetoes']
    assert result['risk']['value'] == 120


def test_exposure_joint_organizer_boundary_and_missing_data():
    data = inputs(); data.update(nonrefundable_spend=3000, joint_organizer=False)
    assert 'S_V4' not in assess(data, config())['vetoes']
    data.update(nonrefundable_spend=4000, joint_organizer=True)
    assert 'S_V4' not in assess(data, config())['vetoes']
    data['tickets'][0]['sales'].pop('base'); data['risk_scores'].pop()
    result = assess(data, config())
    assert result['finance']['status'] == 'pending_input'
    assert result['risk']['value'] is None
    assert 'base' not in [s['key'] for s in result['finance']['scenarios']]
    data['tickets'] = []
    assert assess(data, config())['finance']['pure_breakeven'] is None


def test_calendar_freeze_t30_and_artist_dual_weights():
    data = inputs(); data['show_date'] = '2027-01-14'; data['presale_ratio'] = .59
    data['artists'] = [{'artist_id': 1, 'identity_compliant': True, 'source': source(status='verified'),
                        'metrics': [{'key': k, 'score': i + 1, 'source': source(), 'platform': '授权平台',
                                     'window': '近30日', 'sample_size': 100} for i, k in enumerate(ARTIST_DIMENSIONS)]}]
    result = assess(data, config())
    assert 'closing_stop_loss' in result['plan_triggers']
    assert result['payment_frozen'] is True
    assert result['checkpoints'][4]['date'] == '2026-12-15'
    assert result['artists'][0]['selection_score'] == 55
    assert result['artists'][0]['finance_rank'] == 1
    data['artists'][0]['identity_compliant'] = False
    assert assess(data, config())['artists'][0]['selection_score'] is None


def test_schema_rejects_wrong_rate_overselling_duplicates_and_untraceable_interactions():
    data = config(); data['net_ticket_rate'] = .9
    with pytest.raises(ValidationError): SupplementConfig.model_validate(data)
    data = inputs(); data['tickets'][0]['sales']['base'] = 91
    with pytest.raises(ValidationError): Assessment.model_validate(data)
    data = inputs(); data['receipts'].append(deepcopy(data['receipts'][0]))
    with pytest.raises(ValidationError): Assessment.model_validate(data)
    data = inputs(); data['artists'] = [{'artist_id': 1, 'source': source(), 'metrics': [{'key': 'fans', 'score': 5, 'source': source()}]}]
    with pytest.raises(ValidationError): Assessment.model_validate(data)


def prepare(collaboration):
    client, sessions, identities, project, _, _, _, _ = collaboration
    with sessions() as db:
        e = Evidence(project_id=project, name='实际核验单', file_url='https://example.org/receipt', status='verified')
        db.add(e); db.commit(); evidence_id = e.id
    def post(action, body, account='b_user'):
        return client.post(f'/projects/{project}/supplement/{action}', headers=identities[account][0], json=body)
    return client, sessions, identities, project, evidence_id, post


def test_api_idempotent_versions_history_visibility_and_revoked_access(collaboration):
    client, sessions, identities, project, eid, post = prepare(collaboration)
    payload = {'request_key': 'save-config', 'config': config(eid)}
    response = post('config', payload)
    assert response.status_code == 200, response.text
    cid = response.json()['data']['id']
    assert post('config', payload).json()['data']['id'] == cid
    assert post('config', {**payload, 'request_key': 'new-key'}).json()['data']['id'] == cid
    changed = deepcopy(payload); changed['config']['name'] = '调整口径'
    assert post('config', changed).status_code == 409
    changed['request_key'] = 'config-second'; changed['parent_id'] = cid
    assert post('config', changed).status_code == 200
    data = inputs()
    # Replace all source ids with actual project evidence; cross-project ids never pass validation.
    from app.services.product_supplement import collect_sources
    for s in collect_sources(data): s['evidence_ids'] = [eid]
    body = {'config_id': cid, 'request_key': 'assess', 'inputs': data}
    result = post('assess', body)
    assert result.status_code == 200, result.text
    rid = result.json()['data']['id']
    assert post('assess', body).json()['data']['id'] == rid
    assert post('assess', {**body, 'request_key': 'assess-again'}).json()['data']['id'] == rid
    with sessions() as db:
        assert db.query(ProjectWorkEvent).filter_by(event_type='supplement_assessment').count() == 1
        assert db.get(ProjectWorkEvent, rid).payload['config_snapshot']['name'] == '已确认口径'
    assert client.get(f'/projects/{project}/supplement').status_code == 401
    grant = collaboration[-1]
    for account in ('brand_user', 'g_user', 'investor_user', 'artist_user'):
        grant(account)
        view = client.get(f'/projects/{project}/supplement', headers=identities[account][0])
        assert view.status_code == 200, view.text
        assert view.json()['data']['visibility'] == 'external'
        assert 'profit' not in view.text and 'finance' not in view.text and 'selection_score' not in view.text
        assert post('assess', body, account).status_code == 403
    assert client.get(f'/projects/{project}/supplement', headers=identities['c_user'][0]).status_code == 403
    assert client.get(f'/projects/{project}/supplement', headers=identities['root'][0]).status_code == 403


def test_api_rejects_foreign_unverified_proof_future_config_and_invalid_dispatch(collaboration):
    _, sessions, _, _, eid, post = prepare(collaboration)
    bad = config(eid); bad['evidence_ids'] = [999999]
    assert post('config', {'request_key': 'bad-proof', 'config': bad}).status_code == 422
    c = config(eid); c['effective_date'] = '2027-01-01'
    cid = post('config', {'request_key': 'future', 'config': c}).json()['data']['id']
    assert post('assess', {'request_key': 'future-assessment', 'config_id': cid, 'inputs': inputs()}).status_code == 422
    cid = post('config', {'request_key': 'current', 'config': config(eid)}).json()['data']['id']
    data = inputs(); data['receipts'] = []
    from app.services.product_supplement import collect_sources
    for s in collect_sources(data): s['evidence_ids'] = [eid]
    data['ticket_source'].update(tier='third', status='verified')
    assert post('assess', {'request_key': 'media', 'config_id': cid, 'inputs': data}).status_code == 422
    data['ticket_source'].update(tier='first', status='pending')
    rid = post('assess', {'request_key': 'ok', 'config_id': cid, 'inputs': data}).json()['data']['id']
    assert post('dispatch', {'request_key': 'invalid-rule', 'assessment_id': rid, 'rule_keys': ['unknown']}).status_code == 422
    assert post('verify', {'request_key': 'invalid-review', 'assessment_id': rid, 'evidence_ids': [eid], 'note': '人工复核'}).status_code == 422
    with sessions() as db: assert db.query(Task).filter_by(project_id=collaboration[3]).count() == 0


def test_api_rule_link_and_dispatch_create_one_real_task(collaboration):
    client, sessions, identities, project, eid, post = prepare(collaboration)
    from app.models import DecisionReport, DecisionRuleVersion
    from app.services.decision_catalog import builtin_catalog
    rules = builtin_catalog()['config']
    key = rules['conditions'][0]['key']
    owner_id = identities['b_user'][1]['user']['id']
    tenant_id = identities['b_user'][1]['current_tenant']['id']
    with sessions() as db:
        rule = DecisionRuleVersion(tenant_id=tenant_id, version_no=1, name='正式规则', config=rules, source='规则依据', created_by=owner_id)
        db.add(rule); db.flush()
        rule_id = rule.id
        data = inputs()
        report = DecisionReport(tenant_id=tenant_id, project_id=project, rule_version_id=rule_id,
            fingerprint='linked-report', inputs=data, rule_snapshot=rules, verification_status='verified',
            result={'status': 'ready_for_review', 'rule_hits': [{'key': key, 'message': '触发整改'}], 'rule_checks': [{}] * 32,
                    'unresolved_rules': [], 'vetoes': [], 'plan_triggers': []}, created_by=owner_id)
        db.add(report); db.commit(); report_id = report.id
    c = config(eid); c.update(rule_version_id=rule_id, rule_actions=[{'rule_key': key, 'category': '个唱', 'action': '复核方案', 'owner_id': owner_id, 'due_date': '2026-12-20'}])
    cid = post('config', {'request_key': 'rule-config', 'config': c}).json()['data']['id']
    data = inputs(); data['rule_report_id'] = report_id
    from app.services.product_supplement import collect_sources
    for s in collect_sources(data): s['evidence_ids'] = [eid]
    response = post('assess', {'request_key': 'linked', 'config_id': cid, 'inputs': data})
    assert response.status_code == 200, response.text
    rid = response.json()['data']['id']
    dispatch = {'request_key': 'dispatch-once', 'assessment_id': rid, 'rule_keys': [key]}
    response = post('dispatch', dispatch)
    assert response.status_code == 200, response.text
    task_ids = response.json()['data']['task_ids']
    assert post('dispatch', {**dispatch, 'request_key': 'dispatch-again'}).json()['data']['task_ids'] == task_ids
    with sessions() as db:
        assert db.query(Task).filter_by(project_id=project).count() == 1
        task = db.get(Task, task_ids[0]); assert task.assignee_id == owner_id and task.due_date == '2026-12-20'
        artist_id = db.query(Artist).first().id
    ready = deepcopy(data)
    ready['checkpoints'] = [{'key': k, 'completed': True, 'source': source(eid, 'verified')} for k in config(eid)['checkpoint_days']]
    ready['clearances'] = [{'work': '正式节目', 'gate': gate, 'source': source(eid, 'verified')} for gate in ['G1', 'G2', 'G3']]
    ready['artists'] = [{'artist_id': artist_id, 'identity_compliant': True, 'source': source(eid, 'verified'),
                         'metrics': [{'key': k, 'score': 5, 'source': source(eid, 'verified'), 'platform': '授权平台',
                                      'window': '近30日', 'sample_size': 100} for k in ARTIST_DIMENSIONS]}]
    for s in collect_sources(ready): s['status'] = 'verified'
    reviewable = post('assess', {'request_key': 'reviewable', 'config_id': cid, 'inputs': ready})
    assert reviewable.status_code == 200, reviewable.text
    record = reviewable.json()['data']
    assert record['payload']['result']['status'] == 'ready_for_review'
    original = deepcopy(record['payload'])
    review_body = {'request_key': 'sign', 'assessment_id': record['id'], 'evidence_ids': [eid], 'note': '已人工核验并签署'}
    signed = post('verify', review_body)
    assert signed.status_code == 200, signed.text
    assert post('verify', {**review_body, 'request_key': 'sign-again'}).json()['data']['id'] == signed.json()['data']['id']
    with sessions() as db: assert db.get(ProjectWorkEvent, record['id']).payload == original
    data['total_cost'] = 12000
    assert post('assess', {'request_key': 'mismatch', 'config_id': cid, 'inputs': data}).status_code == 422


def test_api_receipts_cannot_bypass_revoked_project_grants(collaboration):
    client, sessions, identities, project, eid, post = prepare(collaboration)
    from app.models import User, ProjectGrant
    with sessions() as db:
        db.get(User, identities['root'][1]['user']['id']).group_code = 'Organizer'
        db.add(ProjectGrant(tenant_id=identities['root'][1]['current_tenant']['id'], project_id=project,
                            user_id=identities['root'][1]['user']['id'], group_code='Organizer',
                            duties=['collaborate', 'manage', 'finance']))
        db.commit()
    payload = {'request_key': 'delegated-config', 'config': config(eid)}
    assert post('config', payload, 'root').status_code == 200
    with sessions() as db:
        row = db.query(ProjectGrant).filter_by(project_id=project, user_id=identities['root'][1]['user']['id']).one()
        row.status = 'revoked'; db.commit()
    assert post('config', payload, 'root').status_code == 403


def test_history_does_not_lose_configuration_after_many_reports(collaboration):
    client, sessions, identities, project, eid, post = prepare(collaboration)
    cid = post('config', {'request_key': 'retained-config', 'config': config(eid)}).json()['data']['id']
    tenant_id = identities['b_user'][1]['current_tenant']['id']
    with sessions() as db:
        db.add_all([ProjectWorkEvent(tenant_id=tenant_id, project_id=project, event_type='supplement_assessment',
            business_key=f'history-{i}', idempotency_key=f'history-{i}', status='recorded', payload={}) for i in range(101)])
        db.commit()
    result = client.get(f'/projects/{project}/supplement', headers=identities['b_user'][0]).json()['data']
    assert [c['id'] for c in result['configs']] == [cid]
    assert len(result['assessments']) == 100


def test_incomplete_legacy_rule_report_cannot_unlock_manual_signoff():
    report = {'verification_status': 'verified', 'result': {'status': 'pending_input', 'rule_checks': [{}] * 32,
              'rule_hits': [], 'missing_fields': ['available_funds'], 'vetoes': [], 'plan_triggers': []}}
    assert assess(inputs(), config(), report)['rules_complete'] is False


def test_dispatch_category_cannot_remove_linked_hard_veto():
    c = config(); c['rule_actions'] = [{'rule_key': 'V1', 'category': '剧院', 'action': '复核', 'owner_id': 1}]
    report = {'verification_status': 'verified', 'result': {'status': 'vetoed', 'rule_checks': [{}] * 32,
              'rule_hits': [{'key': 'V1'}], 'vetoes': ['V1'], 'plan_triggers': []}}
    result = assess(inputs(), c, report)
    assert result['rule_hits'] == []
    assert result['vetoes'] == ['V1'] and result['status'] == 'vetoed'
