"""Deterministic supplement computations; estimates stay separate from verification."""
from datetime import date, timedelta
from app.schemas.product_supplement import CHECKPOINTS, GROUPS, RISK_DIMENSIONS, ARTIST_DIMENSIONS


def catalog():
    return {
        'version': 'product-supplement-v2-1',
        'risk_dimensions': [{'key': k, 'category': v[0], 'label': v[1], 'max_score': 10}
                            for k, v in RISK_DIMENSIONS.items()],
        'artist_dimensions': ARTIST_DIMENSIONS,
        'checkpoints': [{'key': k, 'days': v[0], 'label': v[1]} for k, v in CHECKPOINTS.items()],
        'tax_references': {'simple': .8504, 'general': .8218},
        'notice': '净票房系数须逐项目由财务确认；来源核验与人工签字独立于计算。',
    }


def finance(inputs, config, *, require_sources=True):
    required = ('total_cost', 'gift_cost_in_budget', 'ticket_source', 'cost_source') if require_sources else ('total_cost', 'gift_cost_in_budget')
    missing = [k for k in required if inputs.get(k) is None]
    tiers = inputs['tickets']
    if not tiers:
        missing.append('tickets')
    for t in tiers:
        missing.extend(f'tickets.{t["name"]}.{s}' for s in ('conservative', 'base', 'optimistic') if s not in t['sales'])
    gifts = sum(t['price'] * t['gifts'] for t in tiers)
    full_net = sum(t['price'] * (t['seats'] - t['gifts']) for t in tiers) * config['net_ticket_rate']
    if tiers and full_net <= 0:
        missing.append('positive_sellable_ticket_pool')
    adjusted = (inputs['total_cost'] + (0 if inputs['gift_cost_in_budget'] else gifts)
                if inputs.get('total_cost') is not None and inputs.get('gift_cost_in_budget') is not None else None)
    scenarios = []
    for scenario in ('conservative', 'base', 'optimistic'):
        if adjusted is None or not tiers or any(scenario not in t['sales'] for t in tiers):
            continue
        rows = [{'name': t['name'], 'sold': t['sales'][scenario],
                 'gross': round(t['price'] * t['sales'][scenario], 2)} for t in tiers]
        gross = sum(t['price'] * t['sales'][scenario] for t in tiers)
        net = gross * config['net_ticket_rate']
        sold = sum(t['sales'][scenario] for t in tiers)
        weighted_price = gross / sold if sold else None
        scenarios.append({'key': scenario, 'tiers': rows, 'gross': round(gross, 2), 'net': round(net, 2),
                          'sold': sold, 'weighted_price': round(weighted_price, 2) if weighted_price else weighted_price,
                          'profit': round(net - adjusted, 2), 'sponsorship_gap': round(max(adjusted - net, 0), 2)})
    return {'status': 'pending_input' if missing else 'calculated', 'missing_fields': missing,
            'gift_face_cost': round(gifts, 2), 'adjusted_cost': adjusted, 'full_sellable_net': round(full_net, 2),
            'pure_breakeven': adjusted / full_net if adjusted is not None and full_net > 0 else None,
            'scenarios': scenarios,
            'formula': '逐档收入=票档价格×该档销量；净票房=逐档收入之和×已确认系数；赠票票面计成本（已纳入预算时不重复计入）；纯票房保本基线不含赞助或补贴。'}


def assess(inputs, config, rule_report=None):
    money = finance(inputs, config)
    missing = list(money['missing_fields'])
    scores = {s['key']: s for s in inputs['risk_scores']}
    missing_scores = [k for k in RISK_DIMENSIONS if k not in scores]
    group_scores = {group: sum(s['score'] for key, s in scores.items() if RISK_DIMENSIONS[key][0] == group)
                    for group in GROUPS}
    risk = {'value': None if missing_scores else round(sum(group_scores.values()), 2), 'max': 120,
            'groups': [{'key': k, 'label': label, 'value': group_scores[k], 'max': 30} for k, label in GROUPS.items()],
            'missing': missing_scores, 'dimensions': list(scores.values())}
    gates = ['permit_received', 'presale_started', 'headliner', 'venue_level_verified',
             'local_occupancy_cap', 'nonrefundable_spend', 'joint_organizer', 'regional_artist']
    if inputs.get('regional_artist'):
        gates.append('regional_application_lead_days')
    missing.extend(k for k in gates if inputs.get(k) is None)
    vetoes, plans = [], []
    if inputs.get('permit_received') is False and inputs.get('presale_started') is True:
        vetoes.append('S_V1')
    if inputs.get('headliner') is True and inputs.get('venue_level_verified') is False:
        vetoes.append('S_V2')
    # The supplement's baseline deliberately excludes subsidy and in-kind sponsorship.
    if money['pure_breakeven'] is not None and inputs.get('local_occupancy_cap') is not None and money['pure_breakeven'] > inputs['local_occupancy_cap'] + config['local_occupancy_margin']:
        vetoes.append('S_V3')
    exposure = (inputs['nonrefundable_spend'] / inputs['total_cost']
                if inputs.get('total_cost') and inputs.get('nonrefundable_spend') is not None else None)
    if exposure is not None and exposure > config['exposure_limit'] and inputs.get('joint_organizer') is False:
        vetoes.append('S_V4')
    if inputs.get('regional_artist') is True and inputs.get('regional_application_lead_days') is not None and inputs['regional_application_lead_days'] < config['regional_application_days']:
        vetoes.append('S_V5')
    checkpoints = {c['key']: c for c in inputs['checkpoints']}
    day = date.fromisoformat(inputs['as_of'])
    show = date.fromisoformat(inputs['show_date']) if inputs.get('show_date') else None
    calendar = []
    for key, (_, label) in CHECKPOINTS.items():
        due = show - timedelta(days=config['checkpoint_days'][key]) if show else None
        item = checkpoints.get(key)
        done = bool(item and item['completed'] and item['source']['status'] == 'verified')
        status = 'verified' if done else 'overdue' if due and due < day else 'pending'
        calendar.append({'key': key, 'label': label, 'date': due.isoformat() if due else None,
                         'status': status, 'payment_frozen': bool(due and due <= day and not done),
                         'source': item['source'] if item else None})
        if not item:
            missing.append(f'checkpoints.{key}')
    if show and (show - day).days <= config['checkpoint_days']['ticket_freeze']:
        if inputs.get('presale_ratio') is None:
            missing.append('presale_ratio')
        elif inputs['presale_ratio'] < config['closing_sales_floor']:
            plans.append('closing_stop_loss')
    if not show:
        missing.append('show_date')
    rankings = []
    for artist in inputs['artists']:
        metrics = {m['key']: m for m in artist['metrics']}
        gaps = [k for k in ARTIST_DIMENSIONS if k not in metrics]
        compliant = artist['identity_compliant'] is True and artist['source']['status'] == 'verified'
        weighted = bool(config['artist_weights'] and not gaps and compliant)
        rankings.append({'artist_id': artist['artist_id'], 'eligible': compliant,
                         'missing': gaps, 'selection_score': round(sum(metrics[w['key']]['score'] * w['selection'] for w in config['artist_weights']) * 10, 2) if weighted else None,
                         'finance_score': round(sum(metrics[w['key']]['score'] * w['finance'] for w in config['artist_weights']) * 10, 2) if weighted else None,
                         'source': artist['source'], 'metrics': artist['metrics']})
    cash = sum(r['amount'] for r in inputs['receipts'] if r['kind'] == 'cash' and r['source']['status'] == 'verified')
    sponsorship = {'received_cash': round(cash, 2), 'commission': round(cash * config['commission_rate'], 2),
                   'excluded_amount': round(sum(r['amount'] for r in inputs['receipts'] if r['kind'] != 'cash' or r['source']['status'] != 'verified'), 2),
                   'rights': inputs['rights'], 'receipts': inputs['receipts']}
    action_map = {a['rule_key']: a for a in config['rule_actions']}
    applicable = lambda key: key not in action_map or action_map[key]['category'] in {'通用', config.get('project_category')}
    rule_hits = [r for r in rule_report['result'].get('rule_hits', []) if applicable(r['key'])] if rule_report else []
    rules_complete = bool(rule_report and len(rule_report['result'].get('rule_checks', [])) == 32
                          and not rule_report['result'].get('unresolved_rules')
                          and not rule_report['result'].get('missing_fields')
                          and not rule_report['result'].get('configuration_gaps')
                          and rule_report['result'].get('status') in {'ready_for_review', 'requires_plan', 'vetoed'})
    rules_complete = rules_complete and rule_report.get('verification_status') == 'verified'
    if rule_report:
        # A dispatch category can never undo a veto in the linked decision report.
        vetoes.extend(rule_report['result'].get('vetoes', []))
        plans.extend(key for key in rule_report['result'].get('plan_triggers', []) if applicable(key))
    sources = collect_sources(inputs)
    pending_sources = sum(s['status'] != 'verified' for s in sources)
    missing.extend(f'risk_scores.{k}' for k in missing_scores)
    if not inputs.get('gate_source'):
        missing.append('gate_source')
    clearance_gaps = [{'work': work, 'missing': sorted({'G1', 'G2', 'G3'} -
                       {c['gate'] for c in inputs['clearances'] if c['work'] == work and c['source']['status'] == 'verified'})}
                      for work in sorted({c['work'] for c in inputs['clearances']})]
    if not inputs['clearances'] or any(c['missing'] for c in clearance_gaps):
        missing.append('clearances')
    if not rules_complete:
        missing.append('complete_32_rules_report')
    if not config['artist_weights']:
        missing.append('artist_weights')
    if not config.get('project_category'):
        missing.append('project_category')
    if not inputs['artists']:
        missing.append('artists')
    elif any(a['missing'] or not a['eligible'] for a in rankings):
        missing.append('artist_metrics_or_identity')
    for field, rank_field in (('selection_score', 'selection_rank'), ('finance_score', 'finance_rank')):
        ordered = sorted((a for a in rankings if a[field] is not None), key=lambda a: (-a[field], a['artist_id']))
        for index, artist in enumerate(ordered, 1):
            artist[rank_field] = index
    for artist in rankings:
        artist['rank_difference'] = (artist.get('selection_rank') != artist.get('finance_rank')
                                     if artist.get('selection_rank') is not None else None)
    plans.extend(f'checkpoint_{c["key"]}' for c in calendar if c['payment_frozen'])
    status = 'vetoed' if vetoes else 'pending_input' if missing else 'pending_verification' if pending_sources else 'requires_plan' if plans else 'ready_for_review'
    return {'formula_version': 'product-supplement-v2-1', 'status': status, 'finance': money, 'risk': risk,
            'vetoes': sorted(set(vetoes)), 'plan_triggers': sorted(set(plans)), 'exposure_ratio': exposure,
            'checkpoints': calendar, 'artists': rankings, 'sponsorship': sponsorship,
            'sources': sources, 'cases': inputs['cases'], 'clearances': inputs['clearances'],
            'clearance_gaps': clearance_gaps,
            'missing_fields': sorted(set(missing)), 'pending_sources': pending_sources,
            'rule_report_id': inputs.get('rule_report_id'), 'rule_hits': rule_hits,
            'rule_actions': config['rule_actions'], 'rules_complete': rules_complete,
            'payment_frozen': any(c['payment_frozen'] for c in calendar),
            'notice': '计算结果为待人工审核记录；未核验的公开资料不构成销量、票房或审批结论。'}


def collect_sources(inputs):
    sources = [inputs[k] for k in ('ticket_source', 'cost_source', 'gate_source') if inputs.get(k)] + inputs['sources']
    for field in ('risk_scores', 'artists', 'checkpoints', 'receipts', 'rights', 'clearances', 'cases'):
        for row in inputs[field]:
            sources.append(row['source'])
            sources.extend(m['source'] for m in row.get('metrics', []))
    return sources
