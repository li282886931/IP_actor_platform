import json
from types import SimpleNamespace

import pytest

from app.integrations import weibo_api


def test_topic_search_uses_application_credentials_and_normalizes_response(monkeypatch):
    calls = []
    monkeypatch.setenv("WEIBO_APP_KEY", "test-app-key")
    monkeypatch.setenv("WEIBO_ACCESS_TOKEN", "test-access-token")

    class Session:
        def get(self, url, **kwargs):
            calls.append((url, kwargs))
            return SimpleNamespace(status_code=200, content=json.dumps({
                "topics": [{"id": "123", "topic_name": "演唱会", "user": {"screen_name": "艺人"}}],
            }, ensure_ascii=False).encode("utf-8"))

        def close(self):
            pass

    monkeypatch.setattr(weibo_api.requests, "Session", Session)
    result = weibo_api.search_topics({"keywords": "演唱会", "count": 200, "page": 0})
    assert calls[0][0] == weibo_api.TOPIC_SEARCH_URL
    assert calls[0][1]["params"] == {
        "q": "演唱会", "count": 100, "page": 1,
        "source": "test-app-key", "access_token": "test-access-token",
    }
    assert calls[0][1]["allow_redirects"] is False
    assert result["records"][0]["value_json"]["text"] == "演唱会"
    assert result["records"][0]["value_json"]["url"] == "https://m.weibo.cn/detail/123"
    assert "test-access-token" not in str(result)


def test_missing_app_key_stops_before_network(monkeypatch):
    monkeypatch.delenv("WEIBO_APP_KEY", raising=False)
    monkeypatch.setattr(weibo_api.requests, "Session", lambda: pytest.fail("network called"))
    with pytest.raises(ValueError, match="WEIBO_APP_KEY"):
        weibo_api.search_topics({"keywords": "演唱会"})


def test_weibo_connection_test_reports_application_review_restriction(monkeypatch):
    monkeypatch.setenv("WEIBO_APP_KEY", "test-app-key")

    class Session:
        def get(self, *args, **kwargs):
            return SimpleNamespace(status_code=403, content=b'{"error_code":21321,"error":"unaudited"}')

        def close(self):
            pass

    monkeypatch.setattr(weibo_api.requests, "Session", Session)
    with pytest.raises(ValueError, match="21321"):
        weibo_api.connection_test()
