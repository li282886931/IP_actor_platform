import json
from types import SimpleNamespace

import pytest
import requests
from fastapi import HTTPException

from test_live_analysis import live
from app.models import Fact, Project, ProjectVersion
from app.services import live_analysis
from app.services.project_data import excerpt_content


def test_cloud_model_receives_authorized_context_without_thinking(live, monkeypatch):
    client, sessions, headers, (pid, _, _) = live
    monkeypatch.setenv('LLM_PROVIDER', 'siliconflow')
    monkeypatch.setenv('SILICONFLOW_API_KEY', 'test-private-key')
    monkeypatch.setenv('SILICONFLOW_MODEL', 'configured-model')
    monkeypatch.setenv('SILICONFLOW_BASE_URL', 'https://api.siliconflow.cn/v1')
    with sessions() as db:
        project = db.get(Project, pid)
        project.schedule = '2027-02-20'
        db.add(Fact(project_id=pid, title='新资料档期', content='2027-03-06 待书面确认', status='pending'))
        version = ProjectVersion(project_id=pid, version_no=1, input_snapshot={}, finance_result={})
        db.add(version)
        db.flush()
        project.current_version_id = version.id
        db.commit()
    class Response:
        def raise_for_status(self): pass
        def json(self):
            return {'choices': [{'message': {'content': '<think>hidden</think>档期与财务参数待核验。'}}]}
    def post(url, **kwargs):
        assert url == 'https://api.siliconflow.cn/v1/chat/completions'
        assert kwargs['headers']['Authorization'] == 'Bearer test-private-key'
        body = kwargs['json']
        assert body['model'] == 'configured-model'
        assert body['enable_thinking'] is False and body['max_tokens'] == 1800
        assert 'thinking_budget' not in body
        context = json.loads(body['messages'][1]['content'])['project']
        assert context['schedule'] == '2027-02-20'
        assert context['facts'][0]['content'] == '2027-03-06 待书面确认'
        assert 'avg_ticket_price' in context['missing_financial_fields']
        assert context['finance_result'] == {}
        return Response()
    monkeypatch.setattr(live_analysis.requests, 'post', post)
    response = client.post('/agent/chat', headers=headers, json={'project_id': pid, 'message': '研判', 'use_ai': True})
    assert response.status_code == 200, response.text
    assert response.json()['data']['answer_mode'] == 'ai'
    assert 'hidden' not in response.text
    response = client.post(f'/projects/{pid}/analysis-jobs', headers=headers, json={'use_ai': True})
    assert response.status_code == 200, response.text
    job = response.json()['data']
    assert job['result']['model_analysis'] == '档期与财务参数待核验。'
    assert job['result']['recommendation'] == 'conditional_advance'
    assert client.get(f"/projects/{pid}/analysis-jobs/{job['id']}").status_code == 401
    assert client.post(f'/projects/{pid}/analysis-jobs', json={'use_ai': True}).status_code == 401
    from app.miniapp.screens.agent import _agent_chat_screen
    from app.miniapp.screens.common import ScreenRequestContext
    with sessions() as db:
        project = db.get(Project, pid)
        private_result = _agent_chat_screen(db, ScreenRequestContext(tenant_id=project.tenant_id, project_id=pid, user_id=999))
        assert private_result['options']['latest_analysis'] is None
        assert db.get(Project, pid).avg_ticket_price is None
        assert db.get(Project, pid).schedule == '2027-02-20'
        assert db.query(Fact).filter_by(project_id=pid).one().status == 'pending'


def test_finance_denied_context_never_sends_private_values(live, monkeypatch):
    _, sessions, _, (pid, _, _) = live
    ctx = SimpleNamespace(user=SimpleNamespace(group_code='A'))
    def access(db, context, project_id, duty=None):
        if duty == 'finance':
            raise HTTPException(403, 'denied')
    monkeypatch.setattr(live_analysis, 'project_access', access)
    with sessions() as db:
        project = db.get(Project, pid)
        project.artist_fee = 999999
        db.add(Fact(project_id=pid, title='内部报价', content='private-price'))
        db.flush()
        result = live_analysis.decision_context(db, ctx, project)
    assert 'financial_inputs' not in result
    assert result['facts'] == [] and result['facts_omitted_count'] == 1
    assert 'private-price' not in json.dumps(result) and '999999' not in json.dumps(result)


def test_cloud_failure_returns_rules_without_provider_error_details(monkeypatch):
    monkeypatch.setenv('LLM_PROVIDER', 'siliconflow')
    monkeypatch.setenv('SILICONFLOW_API_KEY', 'test-secret')
    def fail(*args, **kwargs):
        raise requests.Timeout('private-provider-detail')
    monkeypatch.setattr(live_analysis.requests, 'post', fail)
    answer, mode, warning = live_analysis.synthesize(SimpleNamespace(name='项目', city='昆明', status='draft'), '判断', [], '规则结果')
    assert answer == '规则结果' and mode == 'rules' and '失败' in warning
    assert 'private-provider-detail' not in warning


def test_document_excerpt_prioritizes_text_over_long_metadata():
    text = excerpt_content({'a_metadata': 'x' * 2000, 'text': '昆明新亚洲体育场，2027-03-06，待核验', 'raw_cells': ['23000座']})
    assert '2027-03-06' in text[:700] and '23000' in text[:700]


def test_truncated_model_answer_is_not_presented_as_complete(monkeypatch):
    monkeypatch.setenv('LLM_PROVIDER', 'llama-server')
    monkeypatch.setenv('LLAMA_SERVER_URL', 'http://127.0.0.1:8080/v1/chat/completions')
    class Response:
        def raise_for_status(self): pass
        def json(self):
            return {'choices': [{'finish_reason': 'length', 'message': {'content': '未完成的结论'}}]}
    def post(url, **kwargs):
        prompt = kwargs['json']['messages'][0]['content']
        assert '不得设置已核验事实章节' in prompt
        assert '不代表其他项目不存在' in prompt
        assert '限800个汉字' in prompt
        return Response()
    monkeypatch.setattr(live_analysis.requests, 'post', post)
    answer, mode, warning = live_analysis.synthesize(SimpleNamespace(name='项目', city='昆明', status='draft'), '判断', [], '完整规则结果')
    assert answer == '完整规则结果' and mode == 'rules' and '截断' in warning
