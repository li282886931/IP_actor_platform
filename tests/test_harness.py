import base64
import json

import pytest

from app.models import Project
from app.services import harness
from test_live_analysis import live


def media(name, data):
    return {'name': name, 'data': base64.b64encode(data).decode('ascii')}


def test_voice_intake_then_explicit_project_creation(live,monkeypatch):
    from test_ai_user_isolation import login
    client,sessions,headers,(pid,_,_)=live
    spoken='项目名称春日现场，城市杭州，档期2027年3月6日。'
    monkeypatch.setattr(harness,'audio_text',lambda _: (spoken,'multimodal'))
    def parse(ctx,q,t,file,reads,allowed):
        assert ctx['scope']=='project_intake' and not reads and t==spoken
        assert 'name' in allowed and 'venue_id' not in allowed
        return '请核对', [dict(field=k,value=v,evidence=spoken) for k,v in
            [('name','春日现场'),('city','杭州'),('schedule','2027-03-06'),('venue','未提及场馆')]]
    monkeypatch.setattr(harness,'answer_model',parse)
    body={'purpose':'project_intake','audio':media('口述.wav',b'audio')}
    with sessions() as db: before=db.query(Project).count()
    data=client.post('/agent/harness',headers=headers,json=body).json()['data']
    patch={x['field']:x['value'] for x in data['suggestions']}
    assert patch=={'name':'春日现场','city':'杭州','schedule':'2027-03-06'}
    assert data['transcript']==spoken
    with sessions() as db: assert db.query(Project).count()==before
    result=client.post('/projects',headers=headers,json={**patch,'name':'核对后的春日现场'})
    assert result.status_code==200 and result.json()['data']['name']=='核对后的春日现场'
    other,_=login(client,monkeypatch,'c_user')
    assert client.post('/agent/harness',headers=other,json=body).status_code==403
    assert client.post('/agent/harness',headers=headers,json={**body,'project_id':pid}).status_code==403


def test_voice_intake_expands_dates_ticket_tiers_and_real_project_parameters(live, monkeypatch):
    client, sessions, headers, _ = live
    rows = [
        ('name', '春日现场', '项目叫春日现场'),
        ('type', 'festival', '类型是音乐节'),
        ('entry_date', '2027-03-05', '2027年3月5日进场'),
        ('exit_date', '2027-03-07', '2027年3月7日撤场'),
        ('venue_capacity', 2000, '场馆容量2000座'),
        ('expected_attendance', 1200, '预计观众1200人'),
        ('avg_ticket_price', 280, '平均票价280元'),
        ('artist_fee', 120000, '艺人费十二万元'),
        ('venue_cost', 25000, '场租2.5万元'),
        ('marketing_cost', 8000, '宣发费用8000元'),
        ('production_cost', 20000, '制作费2万'),
        ('available_funds', 100000, '已经到账10万元'),
        ('budget_limit', 300000, '总预算30万元'),
        ('ticket_tiers', {'name':'普通票','price':180,'quantity':800}, '普通票180元800张'),
        ('ticket_tiers', {'name':'前排票','price':480,'quantity':400}, '前排票480元400张'),
    ]
    rejected = [
        ('available_funds', 300000, '总预算30万元'),
        ('available_funds', 5000, '实际到账5000元尚未核实'),
        ('marketing_cost', 8000, '宣传费8000元到9000元'),
        ('avg_ticket_price', 180, '普通票180元800张'),
        ('schedule', '2027-03-06', '3月6日演出'),
        ('ticket_tiers', {'name':'学生票','price':99,'quantity':50}, '学生票99元'),
    ]
    spoken = '，'.join(dict.fromkeys(quote for _, _, quote in rows + rejected)) + '。'
    monkeypatch.setattr(harness, 'audio_text', lambda _: (spoken, 'multimodal'))

    def model(ctx, question, transcript, attachment, reads, allowed):
        assert set(allowed) >= {field for field, _, _ in rows}
        return '请核对后创建', [dict(field=f, value=v, evidence=q) for f, v, q in rejected + rows + rows[-1:]]

    monkeypatch.setattr(harness, 'answer_model', model)
    response = client.post('/agent/harness', headers=headers, json={'purpose':'project_intake','audio':media('口述.wav', b'audio')})
    assert response.status_code == 200
    fills = {item['field']: item['value'] for item in response.json()['data']['suggestions']}
    expected = {f: v for f, v, _ in rows if f != 'ticket_tiers'}
    expected['ticket_tiers'] = [rows[-2][1], rows[-1][1]]
    assert fills == expected
    with sessions() as db:
        assert not db.query(Project).filter_by(name='春日现场').first()
    body = {f:v for f,v in fills.items() if f not in {'entry_date','exit_date','budget_limit'}}
    created = client.post('/projects', headers=headers, json=body)
    assert created.status_code == 200, created.text
    with sessions() as db:
        project = db.get(Project, created.json()['data']['id'])
        assert {f:getattr(project,f) for f in body} == body


@pytest.mark.parametrize('stream',[False,True])
def test_general_mode_without_project_uses_only_current_input(live,monkeypatch,stream):
    from test_ai_user_isolation import login
    client,_,_,(pid,source,_) = live
    headers,_ = login(client,monkeypatch,'c_user')
    if stream: headers={**headers,'Accept':'text/event-stream'}
    def forbidden(*args,**kwargs):
        pytest.fail('general mode must never read project data')
    monkeypatch.setattr(harness,'api_reads',forbidden)
    monkeypatch.setattr(harness,'build_project_data',forbidden)
    monkeypatch.setattr(harness.live_analysis,'decision_context',forbidden)
    def model(ctx,q,voice,file,reads,fields):
        assert ctx['scope']=='general' and 'id' not in ctx
        assert not reads and not fields and file['text']=='观演清单'
        return '请按清单核对。', []
    monkeypatch.setattr(harness,'answer_model',model)
    body={'message':'整理清单','attachment':media('清单.txt','观演清单'.encode())}
    response=client.post('/agent/harness',headers=headers,json=body)
    assert response.status_code==200,response.text
    data=([json.loads(l[6:]) for l in response.text.splitlines() if l.startswith('data: ')][-1] if stream else response.json())['data']
    assert data['answer']=='请按清单核对。' and data['project_id'] is None and data['suggestions']==[]
    assert client.post('/agent/harness',json=body).status_code==401
    assert client.post('/agent/harness',headers=headers,json={**body,'reads':[{'source_id':source}]}).status_code==403
    assert client.post('/agent/harness',headers=headers,json={**body,'project_id':pid}).status_code==403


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


@pytest.mark.parametrize('encoding', ['utf-8-sig', 'utf-16', 'gbk'])
def test_assistant_csv_encodings_reach_answer_model(live, monkeypatch, encoding):
    client, _, headers, (pid, _, _) = live
    def answer(context, question, transcript, attachment, reads, allowed):
        assert attachment['text'] == '名称 | 城市\n演出 | 杭州'
        return '附件已核对', []
    monkeypatch.setattr(harness, 'answer_model', answer)
    result = client.post('/agent/harness', headers={**headers, 'Accept': 'text/event-stream'},
                         json={'project_id': pid, 'reads': [], 'attachment': media('报价.csv', '名称,城市\n演出,杭州'.encode(encoding))})
    events = [json.loads(line[6:]) for line in result.text.splitlines() if line.startswith('data: ')]
    assert events[-1]['data']['answer_mode'] == 'ai'
    assert events[-1]['data']['attachment']['name'] == '报价.csv'


@pytest.mark.parametrize('separator', ['\u2028', '\u2029', '\x85'])
def test_document_line_separators_preserved_in_tool_response(separator):
    body = '项目资料' + separator + '附件第二段'
    result = harness.file_tool(harness.Media(**media('资料.txt', body.encode())))
    assert result['text'] == body


@pytest.mark.parametrize('question,with_project', [('', False), ('请摘录附件文字', False), ('结合项目资料对比附件', True)])
def test_file_questions_use_the_uploaded_text_and_only_requested_context(monkeypatch, question, with_project):
    from types import SimpleNamespace
    monkeypatch.setattr(harness, 'generation_connection', lambda *args: SimpleNamespace(url='https://test.invalid', provider='test'))
    monkeypatch.setattr(harness, 'generation_request', lambda *args: {'json': {}})
    def post(url, **kwargs):
        msg = json.loads(kwargs['json']['messages'][1]['content'])
        assert msg['attachment']['text'] == '本次附件内容'
        assert bool(msg['reference_readings']) == with_project
        assert ('facts' in msg['project_background']) == with_project
        assert msg['user_question']
        return SimpleNamespace(raise_for_status=lambda: None, json=lambda: {'content': '{"answer":"本次附件内容","suggestions":[]}'})
    monkeypatch.setattr(harness.requests, 'post', post)
    assert harness.answer_model({'id': 7, 'facts': ['项目背景']}, question, '', {'text': '本次附件内容'}, ['历史资料'], [])[0] == '本次附件内容'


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


def test_harness_stream_reports_real_tool_calls_and_final_result(live, monkeypatch):
    client, _, headers, (pid, api_id, _) = live
    calls = []

    def read(*args, **kwargs):
        calls.append('tool')
        return {'capacity': 1800, 'token': 'private-tool-data'}, {}

    def answer(*args):
        calls.append('answer')
        return '依据已授权资料作答', []

    monkeypatch.setattr(harness.live_reads, 'request_json', read)
    monkeypatch.setattr(harness, 'answer_model', answer)
    accepts_stream = {'Accept': 'text/event-stream'}
    body = {'project_id': pid, 'message': '读取授权资料', 'reads': [{'source_id': api_id}]}
    assert client.post('/agent/harness', headers=accepts_stream, json=body).status_code == 401
    response = client.post('/agent/harness', headers={**headers, **accepts_stream}, json=body)
    assert response.status_code == 200
    assert response.headers['content-type'].startswith('text/event-stream')
    assert response.headers['x-accel-buffering'] == 'no'
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith('data: ')]
    assert [e['message'] for e in events if e['event'] == 'tool'] == [
        '调用数据接口：场馆接口', '场馆接口：已读取，待核验',
    ]
    assert calls == ['tool', 'answer']
    assert [e['event'] for e in events] == ['progress', 'progress', 'tool', 'tool', 'progress', 'progress', 'final']
    assert events[-1]['data']['answer'] == '依据已授权资料作答'
    assert 'private-tool-data' not in response.text

    rejected = client.post('/agent/harness', headers={**headers, **accepts_stream}, json={
        **body, 'reads': [{'source_id': 99999}],
    })
    assert '"event": "error"' in rejected.text and '"status": 403' in rejected.text
    assert calls == ['tool', 'answer']


def test_direct_audio_is_sent_to_multimodal_model_and_supported_values_are_returned(live, monkeypatch):
    client, _, headers, (pid, _, _) = live
    monkeypatch.delenv('HARNESS_AUDIO_PROVIDER', raising=False)
    monkeypatch.delenv('HARNESS_AUDIO_MODEL', raising=False)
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


@pytest.mark.parametrize(('name', 'container'), [
    ('录音.webm', 'matroska'), ('录音.mp3', None), ('录音.m4a', 'mov'), ('录音.ogg', 'ogg'),
])
def test_siliconflow_audio_feeds_harness_draft(live, monkeypatch, name, container):
    client, sessions, headers, (pid, _, _) = live
    monkeypatch.setenv('HARNESS_AUDIO_PROVIDER', 'siliconflow')
    monkeypatch.delenv('HARNESS_AUDIO_API_KEY', raising=False)
    monkeypatch.delenv('HARNESS_AUDIO_MODEL', raising=False)
    monkeypatch.setenv('SILICONFLOW_API_KEY', 'test-siliconflow')
    monkeypatch.setenv('DASHSCOPE_API_KEY', 'test-dashscope')

    def convert(command, **kwargs):
        assert container and command[command.index('-f') + 1] == container
        assert harness.Path(command[command.index('-i') + 1]).read_bytes() == b'audio'
        assert command[-3:] == ['-f', 'mp3', 'pipe:1']
        return harness.subprocess.CompletedProcess(command, 0, stdout=b'converted')

    monkeypatch.setattr(harness.subprocess, 'run', convert)

    class Response:
        def raise_for_status(self): pass
        def json(self):
            return {'choices': [{'message': {'content': '<think>内部推理</think>预计人数一千二百人，平均票价380元。'}}]}

    def post(url, **kwargs):
        assert url == 'https://api.siliconflow.cn/v1/chat/completions'
        assert kwargs['headers']['Authorization'] == 'Bearer test-siliconflow'
        body = kwargs['json']
        assert body['model'] == 'Qwen/Qwen3-Omni-30B-A3B-Instruct'
        assert body['stream'] is False
        audio, prompt = body['messages'][0]['content']
        upload = 'Y29udmVydGVk' if container else 'YXVkaW8='
        assert audio == {'type': 'audio_url', 'audio_url': {'url': f'data:audio/mp3;base64,{upload}'}}
        assert '阿拉伯数字' in prompt['text']
        return Response()

    def answer(context, question, transcript, attachment, reads, allowed):
        assert transcript == '预计人数一千二百人，平均票价380元。'
        return '已核对语音', [
            {'field': 'expected_attendance', 'value': 1200, 'evidence': '一千二百人'},
            {'field': 'avg_ticket_price', 'value': 380, 'evidence': '380元'},
        ]

    monkeypatch.setattr(harness.requests, 'post', post)
    monkeypatch.setattr(harness, 'answer_model', answer)
    response = client.post('/agent/harness', headers=headers, json={
        'project_id': pid, 'reads': [], 'audio': media(name, b'audio')})
    assert response.status_code == 200, response.text
    result = response.json()['data']
    assert result['voice_mode'] == 'multimodal'
    assert {item['field']: item['value'] for item in result['suggestions']} == {
        'expected_attendance': 1200, 'avg_ticket_price': 380}
    with sessions() as db:
        assert db.get(Project, pid).expected_attendance is None


@pytest.mark.parametrize(('source', 'evidence', 'value'), [
    ('一万二千元', '二千元', 2000), ('三点八元', '八元', 8), ('负二百元', '二百元', 200),
    ('38.5元', '5元', 5), ('场租 10 万元', '10 万元', 10),
])
def test_harness_rejects_partial_or_ambiguous_numeric_evidence(source, evidence, value):
    raw = [{'field': 'avg_ticket_price', 'value': value, 'evidence': evidence}]
    assert harness.suggestions(raw, [source], ['avg_ticket_price']) == []


def test_asr_and_unavailable_model_are_reported_without_suggesting_fields(live, monkeypatch):
    client, _, headers, (pid, _, _) = live
    monkeypatch.setenv('HARNESS_AUDIO_PROVIDER', 'asr')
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
