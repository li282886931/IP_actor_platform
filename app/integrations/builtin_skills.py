"""Deterministic evidence tools. No model scores, crawling or financial inference."""
from collections import Counter
from functools import partial
import math

from fastapi import HTTPException
from app.services.project_data import build_project_data, clean, encoded
from app.services.collaboration import project_access

SKILL_KEYS = frozenset({
    'market_research_skill', 'ip_research_skill', 'audience_profile_skill',
    'city_analysis_skill', 'content_strategy_skill', 'hook_analyzer_skill',
    'risk_classification_skill', 'case_retrieval_skill', 'report_synthesis_skill',
    'review_calibration_skill',
})
FILTERS = {
    'audience_profile_skill': ('audience', 'profile', '粉丝', '画像', '年龄', '购票意愿'),
    'city_analysis_skill': ('city', 'venue', '城市', '场馆', '竞品'),
    'case_retrieval_skill': ('case', 'performance', '历史', '演后', '演出', '演唱会'),
    'risk_classification_skill': ('risk', '风险', '审批', '许可', '版权', '延期', '取消'),
}


def authorize(db, ctx, project_id, source):
    if source.tenant_id != ctx.tenant.id:
        raise HTTPException(403, 'Tenant access denied')
    scope = source.scope_config or {}
    if (scope.get('roles') and ctx.user.group_code not in scope['roles']
            or scope.get('project_ids') and project_id not in scope['project_ids']):
        raise HTTPException(403, '缺少此数据源的项目或角色权限')
    return project_access(db, ctx, project_id,
                          duty='finance' if source.connector_key == 'review_calibration_skill' else 'collaborate')


def hook_segments(parameters):
    breakdown = parameters.get('breakdown')
    if not isinstance(breakdown, dict) or not isinstance(breakdown.get('segments'), list):
        return {'status': 'pending_input', 'missing_inputs': ['breakdown.segments：含 start、end 秒数的真实视频分镜']}
    segments = breakdown['segments']
    if not segments or len(segments) > 200:
        return {'status': 'pending_input', 'missing_inputs': ['提供 1 至 200 个分镜']}
    result, last_end = [], 0
    for index, segment in enumerate(segments):
        if not isinstance(segment, dict):
            raise ValueError('Invalid segment')
        start, end = segment.get('start', segment.get('start_time')), segment.get('end', segment.get('end_time'))
        if (any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v)
                for v in (start, end)) or start < last_end or end <= start):
            raise ValueError('Invalid segment interval')
        last_end = end
        if start < 3:
            result.append({'index': index, 'start': start, 'end': min(end, 3),
                           'duration': min(end, 3) - start,
                           'description': str(segment.get('description') or segment.get('visual_content') or '')[:700],
                           'speech_text': str(segment.get('speech_text') or '')[:700],
                           'frame_urls': [str(url)[:2048] for url in (segment.get('frame_urls') or [])[:3]]
                           if isinstance(segment.get('frame_urls'), list) else []})
    return {'status': 'needs_review' if result else 'pending_input', 'segments': result,
            'segment_count': len(result), 'covered_seconds': sum(s['duration'] for s in result),
            'input_origin': '用户提供的分镜，待核验',
            'missing_inputs': [] if result else ['前三秒分镜'],
            'method': '提取与前三秒相交的分镜；不生成吸引力评分'}


def calibration(db, project):
    from app.models import ProjectActual, ProjectVersion
    actual = db.query(ProjectActual).filter_by(project_id=project.id).first()
    version = db.query(ProjectVersion).filter_by(project_id=project.id).order_by(ProjectVersion.version_no.desc()).first()
    forecast = ((version.finance_result or {}).get('scenarios') or {}).get('neutral') if version else None
    if not actual or actual.status != 'verified' or not actual.settled_at or not forecast:
        return {'status': 'pending_input', 'missing_inputs': ['已结算实际收入、成本、利润与真实参数测算版本']}
    rows = []
    for field in ('revenue', 'cost', 'profit'):
        expected, observed = forecast.get(field), getattr(actual, 'actual_' + field)
        if all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
               for v in (expected, observed)):
            rows.append({'field': field, 'forecast': expected, 'actual': observed,
                         'difference': observed - expected, 'unit': 'CNY'})
    return {'status': 'needs_review' if len(rows) == 3 else 'pending_input',
            'version_id': version.id, 'actual_id': actual.id,
            'settled_at': actual.settled_at.isoformat(), 'comparisons': rows,
            'missing_inputs': [] if len(rows) == 3 else ['补齐收入、成本、利润对应的测算与结算字段']}


def run_skill(*, key, source, definition=None, project=None, parameters=None,
              connection_test=False, db=None, ctx=None):
    if connection_test:
        # Exercise the same pure extraction path used by the video runner.
        assert hook_segments({'breakdown': {'segments': [{'start': 0, 'end': 4}]}})['covered_seconds'] == 3
        return {'status': 'connected', 'runner': key}
    if db is None or ctx is None or project is None:
        raise ValueError('Authenticated project context is required')
    authorize(db, ctx, project.id, source)
    if key == 'hook_analyzer_skill':
        result = hook_segments(parameters or {})
    elif key == 'review_calibration_skill':
        result = calibration(db, project)
    else:
        data = build_project_data(db, ctx, project, exclude_source_kinds={'skill'})
        sources = data['sources']
        excerpts = [{**e, 'source_id': s['source_id'], 'source_name': s['source_name']}
                    for s in sources for e in s['excerpts']]
        words = FILTERS.get(key)
        if words:
            excerpts = [e for e in excerpts if any(w in (e['metric'] + ' ' + e['content']).lower() for w in words)]
        topics = Counter()
        for s in sources:
            topics.update(s['topic_record_counts'])
        result = {'status': 'needs_review' if excerpts else 'pending_input',
                  'input_fingerprint': data['fingerprint'],
                  'source_count': data['source_count'], 'record_count': data['record_count'],
                  'verified_count': data['verified_count'], 'pending_count': data['pending_count'],
                  'references': excerpts[:100], 'omitted_reference_count': max(0, len(excerpts) - 100),
                  'method': '按已授权项目来源归纳；摘要有长度限制，计数代表资料条数',
                  'missing_inputs': [] if excerpts else ['当前项目对应的来源资料']}
        if key == 'market_research_skill':
            result['topic_record_counts'] = dict(topics)
        elif key == 'ip_research_skill':
            result['artist_reference_counts'] = dict(Counter(e.get('artist') or '未注明艺人' for e in excerpts))
            result['missing_inputs'] = ['补齐对标艺人的同口径来源资料']
        elif key == 'city_analysis_skill':
            result['city_reference_counts'] = dict(Counter(e.get('city') or '未注明城市' for e in excerpts))
        elif key == 'content_strategy_skill':
            result['proposed_actions'] = [{'topic': topic, 'action': '核验公告与授权后编写对应宣发内容'} for topic in topics]
            result['proposal_status'] = '待负责人确认的建议，未执行发布'
        elif key == 'risk_classification_skill':
            result['classification'] = {topic: count for topic, count in topics.items()
                                        if topic in {'合规与履约', '成本与资金', '天气与现场'}}
        elif key == 'report_synthesis_skill':
            result['source_summaries'] = [{k: s[k] for k in ('source_id', 'source_name', 'record_count',
                'verified_count', 'pending_count', 'topic_record_counts', 'omitted_excerpt_count')} for s in sources]
        elif key == 'audience_profile_skill':
            result['boundary'] = '只归纳引用的画像资料；不推算粉丝比例、销量或转化率'
    return clean({'skill': key, 'project_id': project.id, **result,
                  'requires_human_verification': True, 'financial_inputs_updated': False})


def register_builtin_skills():
    from app.integrations.connector_runtime import register_skill_runner
    for key in SKILL_KEYS:
        register_skill_runner(key, partial(run_skill, key=key))
