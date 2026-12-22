from types import SimpleNamespace

import pytest
import requests

from app.integrations import live_reads, connector_runtime
from app.integrations.baidu_search import SEARCH_URL, fetch_baidu_search


def transport(payload, calls):
    def request(method, url, **kwargs):
        calls.append((method, url, kwargs))
        return payload, {}
    return request


def test_search_request_and_traceable_clean_results():
    calls = []
    result = fetch_baidu_search("private-token", {
        "query": "新白娘子传奇 苏州 演唱会",
        "top_k": 3, "sites": ["damai.cn"], "recency": "year",
        "artist": "赵雅芝", "city": "苏州", "performance": "苏州站",
    }, transport({"request_id": "random", "references": [
        {"title": "演后报道", "url": "https://news.example.org/show",
         "content": "<think>内部内容</think>公开报道 private-token",
         "date": "2025-01-01", "api_key": "hidden"},
        {"url": "https://news.example.org/show", "title": "重复来源"},
        {"url": "javascript:alert(1)"},
        None,
    ]}, calls))
    method, url, options = calls[0]
    assert (method, url) == ("POST", SEARCH_URL)
    assert options["headers"]["Authorization"] == "Bearer private-token"
    assert options["json"] == {
        "messages": [{"role": "user", "content": "新白娘子传奇 苏州 演唱会"}],
        "search_source": "baidu_search_v2", "edition": "standard",
        "resource_type_filter": [{"type": "web", "top_k": 3}],
        "search_filter": {"match": {"site": ["damai.cn"]}},
        "search_recency_filter": "year",
    }
    assert len(result["records"]) == 1
    record = result["records"][0]
    assert record["record_status"] == "needs_review"
    assert record["value_json"]["published_at"] == "2025-01-01"
    assert record["value_json"]["artist"] == "赵雅芝"
    assert record["value_json"]["captured_at"]
    assert "private-token" not in str(result)
    assert "内部内容" not in str(result)
    assert "request_id" not in result["raw_payload"]
    assert "captured_at" not in str(result["raw_payload"])


@pytest.mark.parametrize("parameters", [
    {}, {"query": " "}, {"query": "a", "top_k": 0},
    {"query": "a", "top_k": 51}, {"query": "a", "top_k": True},
    {"query": "a", "recency": "day"}, {"query": "a", "sites": "damai.cn"},
])
def test_invalid_parameters_do_not_call_provider(parameters):
    with pytest.raises(ValueError):
        fetch_baidu_search("key", parameters, lambda *a, **k: pytest.fail("network"))


@pytest.mark.parametrize("payload", [None, [], {}, {"references": None},
                                                    {"references": {}}])
def test_invalid_provider_responses_fail(payload):
    with pytest.raises(ValueError):
        fetch_baidu_search("key", {"query": "演出"}, transport(payload, []))


def test_empty_result_is_valid_and_missing_fields_stay_empty():
    result = fetch_baidu_search("key", {"query": "演出"},
                               transport({"references": []}, []))
    assert result["records"] == []
    result = fetch_baidu_search("key", {"query": "演出"},
                               transport({"references": [{"url": "https://a.org"}]}, []))
    assert result["records"][0]["value_json"]["published_at"] == ""
    assert result["records"][0]["value_json"]["title"] == ""


def test_search_discards_references_outside_trusted_domains():
    result = fetch_baidu_search("key", {
        "query": "测试演出",
        "allowed_domains": ["damai.cn", "gov.cn"],
    }, transport({"references": [
        {"url": "https://www.damai.cn/event/1"},
        {"url": "https://random.example/blog"},
    ]}, []))
    assert [row["value_json"]["source_url"] for row in result["records"]] == [
        "https://www.damai.cn/event/1",
    ]


def test_long_url_has_bounded_identity_and_unclosed_reasoning_is_removed():
    url = "https://news.example.org/" + "a" * 300
    result = fetch_baidu_search("key", {"query": "演出"}, transport({"references": [
        {"url": url, "content": "公开报道<think>内部推理未闭合",
         "title": "标题<reasoning_content>内部推理</reasoning_content>"},
    ]}, []))
    record = result["records"][0]
    assert len(record["entity_id"]) <= 128
    assert record["value_json"]["source_url"] == url
    assert record["value_json"]["summary"] == "公开报道"
    assert record["value_json"]["title"] == "标题"


def test_changing_request_id_order_and_capture_time_does_not_change_hash_input():
    references = [{"url": "https://b.org"}, {"url": "https://a.org"}]
    results = [fetch_baidu_search("key", {"query": "演出"}, transport({
        "references": refs, "request_id": request_id,
    }, [])) for refs, request_id in [(references, "1"), (references[::-1], "2")]]
    assert results[0]["raw_payload"] == results[1]["raw_payload"]


def test_registration_requires_key_and_actual_provider_success(monkeypatch):
    definition = SimpleNamespace(availability="available", source_kind="api",
                                 auth_type="bearer", adapter_key="baidu_search")
    source = SimpleNamespace(credential_ref="BAIDU_SEARCH_PROD")
    monkeypatch.delenv("DATA_CONNECTOR_SECRET_BAIDU_SEARCH_PROD", raising=False)
    assert connector_runtime.test_registration(source, definition)["code"] == "credential_missing"
    monkeypatch.setenv("DATA_CONNECTOR_SECRET_BAIDU_SEARCH_PROD", "key")
    calls = []
    monkeypatch.setattr(live_reads, "request_json",
                        transport({"references": []}, calls))
    assert connector_runtime.test_registration(source, definition)["ok"] is True
    assert calls[0][2]["json"]["resource_type_filter"][0]["top_k"] == 1
    def denied(*args, **kwargs):
        raise requests.HTTPError("unauthorized")
    monkeypatch.setattr(live_reads, "request_json", denied)
    assert connector_runtime.test_registration(source, definition)["ok"] is False
