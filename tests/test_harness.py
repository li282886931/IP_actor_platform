import base64
import json

import pytest

from app.models import Project
from app.services import harness
from test_live_analysis import live


def media(name, data):
    return {'name': name, 'data': base64.b64encode(data).decode('ascii')}


def test_harness_integrates_attachment_and_agent_api_without_writing_back(live, monkeypatch):
    client, sessions, headers, (pid, api_id, _) = live
    seen = []
    def read(method, url, **kwargs):
        seen.append((method, url, kwargs['params']))
        return {'capacity': 1800, 'token': 'server-only'}, {}
    monkeypatch.setattr(harness.live_reads, 'request_json', read)

    def model(context, question, transcript, attachment, readings, allowed):
        assert attachment['tool'] == 'mcp:extract_attachment'
        assert '杭州' in attachment['text']
        assert any('1800' in row['content'] for row in readings)
        assert 'server-only' not in str(readings)
        return '按附件核对场馆与人数。', [
            {'field': 'city', 'value': '杭州', 'evidence': '意向城市：杭州'},
            {'field': 'expected_attendance', 'value': 1200, 'evidence': '预计人数 1200 人'},
            {'field': 'venue_cost', 'value': 10, 'evidence': '场租 10 万元'},
            {'field': 'artist_fee', 'value': 999, 'evidence': '无原文'},
            {'field': 'status', 'value': '通过', 'evidence': '意向城市：杭州'},
        ]

    monkeypatch.setattr(harness, 'answer_model', model)
    response = client.post('/agent/harness', headers=headers, json={'project_id': pid,
        'message': '根据附件分析', 'attachment': media('报价.txt', '意向城市：杭州\n预计人数 1200 人\n场租 10 万元'.encode()),
        'reads': [{'source_id': api_id}]})
    assert response.status_code == 200, response.text
    result = response.json()['data']
    assert result['attachment'] == {'name': '报价.txt', 'tool': 'mcp:extract_attachment', 'truncated': False}
    assert result['readings'] == [{'name': '场馆接口', 'tool': 'agent_api', 'status': 'needs_review'}]
    assert {item['field']: item['value'] for item in result['suggestions']} == {'city': '杭州', 'expected_attendance': 1200}
    assert seen == [('GET', 'https://api.example.org/venues', {'city': '杭州'})]
    with sessions() as db:
        assert db.get(Project, pid).expected_attendance is None


def test_harness_checks_access_and_rejects_mcp_as_data_source(live, monkeypatch):
    client, _, headers, (pid, _, mcp) = live
    monkeypatch.setattr(harness.live_reads, 'read_source', lambda *args: pytest.fail('Unexpected external read'))
    assert client.post('/agent/harness', json={'project_id': pid, 'message': '问答'}).status_code == 401
    assert client.post('/agent/harness', headers=headers, json={'project_id': pid, 'message': '问答', 'reads': [{'source_id': mcp}]}).status_code == 403
    assert client.post('/agent/harness', headers=headers, json={'project_id': pid, 'attachment': media('x.exe', b'bad')}).status_code == 415
    assert client.post('/agent/harness', headers=headers, json={'project_id': pid, 'attachment': media('x.pdf', b'bad')}).status_code == 422
    assert client.post('/agent/harness', headers=headers, json={'project_id': pid}).status_code == 422
    failed = client.post('/agent/harness', headers=headers, json={'project_id': pid,
        'message': '私人文字' * 800})
    assert failed.status_code == 422 and '私人文字' not in failed.text


def test_direct_audio_is_sent_to_multimodal_model_and_supported_values_are_returned(live, monkeypatch):
    client, _, headers, (pid, _, _) = live
    monkeypatch.setenv('HARNESS_AUDIO_API_KEY', 'test-only')
    monkeypatch.setattr(harness, 'answer_model', lambda context, question, transcript, attachment, reads, allowed:
        ('已核对语音', [{'field': 'avg_ticket_price', 'value': 380, 'evidence': transcript}]))
    class Response:
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def raise_for_status(self): pass
        def iter_lines(self):
            yield ('data: '+json.dumps({'choices': [{'delta': {'content': '平均票价 380 元'}}]}, ensure_ascii=False)).encode()
            yield b'data: [DONE]'
    def post(url, **kwargs):
        assert url.startswith('https://dashscope.aliyuncs.com/')
        assert kwargs['json']['model'] == 'qwen3-omni-flash'
        assert kwargs['json']['messages'][0]['content'][0]['input_audio']['data'].startswith('data:audio/wav;base64,')
        return Response()
    monkeypatch.setattr(harness.requests, 'post', post)
    result = client.post('/agent/harness', headers=headers, json={'project_id': pid, 'reads': [], 'audio': media('录音.wav', b'RIFF')})
    assert result.status_code == 200, result.text
    assert result.json()['data']['voice_mode'] == 'multimodal'
    assert result.json()['data']['suggestions'][0]['value'] == 380


def test_asr_and_unavailable_model_are_reported_without_suggesting_fields(live, monkeypatch):
    client, _, headers, (pid, _, _) = live
    monkeypatch.delenv('HARNESS_AUDIO_API_KEY', raising=False)
    monkeypatch.delenv('DASHSCOPE_API_KEY', raising=False)
    monkeypatch.setenv('SILICONFLOW_API_KEY', 'test-only')
    class Response:
        def raise_for_status(self): pass
        def json(self): return {'text': '平均票价 380 元'}
    def post(url, **kwargs):
        assert url == 'https://api.siliconflow.cn/v1/audio/transcriptions'
        assert kwargs['files']['file'][0] == 'test.mp3'
        return Response()
    monkeypatch.setattr(harness.requests, 'post', post)
    result = client.post('/agent/harness', headers=headers, json={'project_id': pid, 'reads': [], 'audio': media('test.mp3', b'ID3')}).json()['data']
    assert result['transcript'] == '平均票价 380 元'
    assert result['voice_mode'] == 'asr'
    assert result['answer_mode'] == 'unavailable'
    assert result['suggestions'] == []
