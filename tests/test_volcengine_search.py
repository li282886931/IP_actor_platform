from types import SimpleNamespace

import pytest
import requests

from app.integrations import connector_runtime, live_reads
from app.integrations.volcengine_search import SEARCH_URL, fetch_volcengine_search
from app.models import DataAsset, DataRecord, Evidence
from test_connector_execution import execution_api, create_job, create_source
from test_main import ai_test_headers


@pytest.fixture(autouse=True)
def authenticated_execution(request):
    if 'execution_api' in request.fixturenames:
        client, sessions, _ = request.getfixturevalue('execution_api')
        client.headers.update(ai_test_headers(sessions))


PARAMETERS = {"query": "赵雅芝 苏州 演唱会公告", "model": "enabled-model"}


def reply(citations=(), *, status="completed", searched=True):
    return {"status": status, "output": [
        *([{"type": "web_search_call", "status": "completed"}] if searched else []),
        {"type": "message", "content": [{"type": "output_text",
          "text": "生成文字不是销量依据", "annotations": list(citations)}]},
        {"type": "reasoning", "summary": "内部推理"},
    ]}


def citation(url="https://www.damai.cn/event/1", **values):
    return {"type": "url_citation", "url": url, "title": "演出公告",
            "summary": "公开资料", "publish_time": "2026-12-01", **values}


def test_ark_request_and_traceable_citations_are_clean_and_bounded():
    calls = []
    def transport(method, url, **options):
        calls.append((method, url, options))
        return reply([
            citation(summary="资料<think>内部</think> secret-key"),
            citation(), citation("javascript:alert(1)"), None,
            {"type": "other", "url": "https://a.org"},
            citation("https://unapproved.org"),
        ]), {}
    result = fetch_volcengine_search("secret-key", {
        **PARAMETERS, "allowed_domains": ["damai.cn"],
        "artist": "赵雅芝", "city": "苏州", "performance": "苏州站",
    }, transport)
    method, url, options = calls[0]
    assert (method, url) == ("POST", SEARCH_URL)
    assert options["headers"]["Authorization"] == "Bearer secret-key"
    assert options["json"]["tools"] == [{"type": "web_search", "sources": ["doubao"]}]
    assert options['json']['input'] == [{'role': 'user', 'content': [{'type': 'input_text', 'text': PARAMETERS['query']}]}]
    assert options['json']['max_output_tokens'] == 800
    assert options['timeout'] == 120
    assert options["json"]["thinking"] == {"type": "disabled"}
    assert options["json"]["max_tool_calls"] == 1
    assert options["json"]["stream"] is False
    assert len(result["records"]) == 1
    record = result["records"][0]
    assert record["record_status"] == "needs_review"
    assert record["value_json"]["published_at"] == "2026-12-01"
    assert record["value_json"]["performance"] == "苏州站"
    assert record["value_json"]["captured_at"]
    assert all(text not in str(result) for text in ("secret-key", "内部"))
    assert result['search_summary'] == '生成文字不是销量依据'
    assert result['summary_status'] == 'needs_review'
    assert '生成文字不是销量依据' not in str(result['records'])
    assert "captured_at" not in str(result["raw_payload"])


def test_example_response_preserves_formal_summary_usage_and_source_site_only():
    response = reply([citation(site_name='北京市人民政府')])
    response['output'][1]['content'][0]['text'] = '<think>hidden</think>演出公开信息 secret-key'
    response['usage'] = {'input_tokens': 2411, 'output_tokens': 212, 'total_tokens': 2623,
                         'tool_usage_details': {'web_search': {'doubao': 1}}, 'error': 'secret-key'}
    result = fetch_volcengine_search('secret-key', {**PARAMETERS, 'sources': ['doubao']},
                                    lambda *a, **k: (response, {}))
    assert result['records'][0]['value_json']['site_name'] == '北京市人民政府'
    assert result['usage'] == {'input_tokens': 2411, 'output_tokens': 212, 'total_tokens': 2623,
                               'tool_usage_details': {'web_search': {'doubao': 1}}}
    assert '演出公开信息' in result['search_summary']
    assert 'secret-key' not in str(result) and 'hidden' not in str(result)
    assert 'search_summary' not in result['raw_payload']
    changed = {**response, 'usage': {'total_tokens': 9000}}
    changed['output'] = [response['output'][0], {'type': 'message', 'content': [{
        'type': 'output_text', 'text': '另一个汇总', 'annotations': [citation(site_name='北京市人民政府')]}]}]
    repeated = fetch_volcengine_search('secret-key', PARAMETERS, lambda *a, **k: (changed, {}))
    assert repeated['raw_payload'] == result['raw_payload']


@pytest.mark.parametrize("changes", [
    {"query": ""}, {"model": ""}, {"model": "https://a.org"}, {"model": None},
    {"top_k": 0}, {"top_k": 51}, {"top_k": True}, {"max_keyword": 0},
    {"max_tool_calls": 11}, {"max_output_tokens": 4097}, {"allowed_domains": "a.org"},
    {'sources': None}, {'sources': []}, {'sources': 'doubao'}, {'sources': ['unknown']},
])
def test_invalid_configuration_never_calls_provider(changes):
    with pytest.raises(ValueError):
        fetch_volcengine_search("key", {**PARAMETERS, **changes},
                               lambda *a, **k: pytest.fail("network"))


@pytest.mark.parametrize("payload", [
    None, {}, [], {"status": "completed", "output": None},
    reply(status="incomplete"), reply(searched=False),
    {"status": "completed", "error": {"message": "denied"}, "output": []},
    {"status": "completed", "output": [{"type": "web_search_call", "status": "failed"}]},
])
def test_unsearched_incomplete_and_failed_responses_cannot_report_success(payload):
    with pytest.raises(ValueError):
        fetch_volcengine_search("key", PARAMETERS, lambda *a, **k: (payload, {}))


def test_empty_search_and_missing_fields_do_not_invent_data():
    result = fetch_volcengine_search("key", PARAMETERS, lambda *a, **k: (reply(), {}))
    assert result["records"] == []
    result = fetch_volcengine_search("key", PARAMETERS, lambda *a, **k: (reply([
        {"type": "url_citation", "url": "https://a.org"},
    ]), {}))
    assert result["records"][0]["value_json"]["published_at"] == ""
    assert result["records"][0]["value_json"]["summary"] == ""


def test_order_request_ids_and_capture_time_do_not_change_hashes():
    items = [citation("https://a.org/1"), citation("https://b.org/2#ref")]
    results = [fetch_volcengine_search("key", PARAMETERS,
               lambda *a, refs=refs, **k: ({**reply(refs), "id": str(len(refs))}, {}))
               for refs in (items, items[::-1])]
    assert results[0]["raw_payload"] == results[1]["raw_payload"]
    assert [r["lineage"]["reference_hash"] for r in results[0]["records"]] == [
        r["lineage"]["reference_hash"] for r in results[1]["records"]]


def test_connection_requires_key_model_and_actual_search(monkeypatch):
    source = SimpleNamespace(credential_ref="VOLCENGINE_SEARCH_PROD", scope_config={})
    definition = SimpleNamespace(availability="available", source_kind="api",
                                 auth_type="bearer", adapter_key="volcengine_search")
    monkeypatch.delenv("DATA_CONNECTOR_SECRET_VOLCENGINE_SEARCH_PROD", raising=False)
    assert connector_runtime.test_registration(source, definition)["code"] == "credential_missing"
    monkeypatch.setenv("DATA_CONNECTOR_SECRET_VOLCENGINE_SEARCH_PROD", "key")
    assert connector_runtime.test_registration(source, definition)["code"] == "model_missing"
    source.scope_config = {"model": "enabled-model"}
    monkeypatch.setattr(live_reads, "request_json", lambda *a, **k: (reply(), {}))
    assert connector_runtime.test_registration(source, definition)["ok"] is True
    monkeypatch.setattr(live_reads, "request_json", lambda *a, **k: (reply(searched=False), {}))
    assert connector_runtime.test_registration(source, definition)["ok"] is False


def test_connection_probe_explicitly_searches_a_city_and_time_window(monkeypatch):
    source = SimpleNamespace(credential_ref='VOLCENGINE_SEARCH_PROD', scope_config={'model': 'enabled-model'})
    definition = SimpleNamespace(availability='available', source_kind='api', auth_type='bearer',
                                 adapter_key='volcengine_search')
    monkeypatch.setenv('DATA_CONNECTOR_SECRET_VOLCENGINE_SEARCH_PROD', 'key')
    def transport(method, url, **options):
        query = options['json']['input'][0]['content'][0]['text']
        assert query.startswith('搜索') and '北京演唱会' in query and '只返回一条' in query
        assert '年' in query and '月' in query
        return reply([citation()]), {}
    monkeypatch.setattr(live_reads, 'request_json', transport)
    assert connector_runtime.test_registration(source, definition)['ok'] is True


def test_authenticated_task_ingestion_reuses_assets_and_records(execution_api, monkeypatch):
    client, sessions, project = execution_api
    source = create_source(client, project, "volcengine_search", scope_config={"model": "enabled-model"})
    monkeypatch.setenv("DATA_CONNECTOR_SECRET_VOLCENGINE_SEARCH_PROD", "key")
    monkeypatch.setattr(live_reads, "request_json", lambda *a, **k: (reply([citation()]), {}))
    ids = []
    for _ in range(2):
        job = create_job(client, project, source)
        response = client.post(f"/external-data/jobs/{job['id']}/run")
        assert response.status_code == 200
        result = response.json()["data"]
        assert result["status"] == "completed"
        assert result['result']['summary_status'] == 'needs_review'
        assert result['result']['search_summary'] == '生成文字不是销量依据'
        ids.append(result["result"]["asset"]["id"])
    assert ids[0] == ids[1]
    with sessions() as db:
        assert db.query(DataAsset).filter_by(data_source_id=source["id"]).count() == 1
        record = db.query(DataRecord).one()
        assert record.record_status == "needs_review"
        assert record.value_json["artist"] == "测试艺人"
        assert db.query(Evidence).filter_by(project_id=project["id"]).one().status == "needs_review"


@pytest.mark.parametrize("case,expected", [("missing_key", "blocked"), ("denied", "failed"),
    ("unsearched", "failed"), ("empty", "completed")])
def test_task_boundaries_do_not_write_false_evidence(execution_api, monkeypatch, case, expected):
    client, sessions, project = execution_api
    source = create_source(client, project, "volcengine_search", scope_config={"model": "enabled-model"})
    monkeypatch.delenv("DATA_CONNECTOR_SECRET_VOLCENGINE_SEARCH_PROD", raising=False)
    if case != "missing_key":
        monkeypatch.setenv("DATA_CONNECTOR_SECRET_VOLCENGINE_SEARCH_PROD", "private-token")
    def transport(*a, **k):
        if case == "missing_key":
            pytest.fail("network")
        if case == "denied":
            raise requests.HTTPError("private-token denied")
        return reply(searched=case != "unsearched"), {}
    monkeypatch.setattr(live_reads, "request_json", transport)
    job = create_job(client, project, source)
    result = client.post(f"/external-data/jobs/{job['id']}/run").json()["data"]
    assert result["status"] == expected
    assert "private-token" not in str(result)
    with sessions() as db:
        assert db.query(DataRecord).count() == 0
        if case != "empty":
            assert db.query(DataAsset).count() == 0


def test_overlapping_search_batches_deduplicate_across_queries(execution_api, monkeypatch):
    client, sessions, project = execution_api
    source = create_source(client, project, "volcengine_search", scope_config={"model": "enabled-model"})
    monkeypatch.setenv("DATA_CONNECTOR_SECRET_VOLCENGINE_SEARCH_PROD", "key")
    batches = iter([[citation("https://a.org"), citation("https://b.org")],
                    [citation("https://b.org"), citation("https://c.org")]])
    monkeypatch.setattr(live_reads, "request_json", lambda *a, **k: (reply(next(batches)), {}))
    for query in ("演出公告", "演后报道"):
        job = create_job(client, project, source, {"query": query})
        assert client.post(f"/external-data/jobs/{job['id']}/run").json()["data"]["status"] == "completed"
    with sessions() as db:
        assert db.query(DataRecord).count() == 3


@pytest.mark.parametrize('authorization', ['', 'Bearer invalid-token'])
def test_new_search_rejects_missing_or_invalid_session_before_network(execution_api, monkeypatch, authorization):
    client, sessions, project = execution_api
    source = create_source(client, project, 'volcengine_search', scope_config={'model': 'enabled-model'})
    job = create_job(client, project, source)
    monkeypatch.setattr(live_reads, 'request_json', lambda *a, **k: pytest.fail('network'))
    response = client.post(f"/external-data/jobs/{job['id']}/run", headers={'Authorization': authorization})
    assert response.status_code == 401
    with sessions() as db:
        assert db.query(DataAsset).count() == 0


def test_new_search_rejects_user_without_project_management(execution_api, monkeypatch):
    from app.models import User
    from app.services.auth import create_session_token
    client, sessions, project = execution_api
    source = create_source(client, project, 'volcengine_search', scope_config={'model': 'enabled-model'})
    job = create_job(client, project, source)
    with sessions() as db:
        user = db.query(User).filter_by(group_code='Audience').first()
        token = create_session_token(user.id, project['tenant_id'])
    monkeypatch.setattr(live_reads, 'request_json', lambda *a, **k: pytest.fail('network'))
    response = client.post(f"/external-data/jobs/{job['id']}/run", headers={'Authorization': 'Bearer ' + token})
    assert response.status_code == 403
