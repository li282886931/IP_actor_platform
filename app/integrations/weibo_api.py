"""微博开放平台适配：话题搜索（只读）。

官方接口：
    GET https://api.weibo.com/2/search/topics.json
        q=<关键词>  count=<条数>  page=<页码>  source=<AppKey>  [access_token=<用户令牌>]

说明：
    搜索类接口属于高级权限，微博开放平台对未通过审核的应用统一返回
    21321（applications over the unaudited use restrictions）；正常调用还需要
    OAuth2 授权得到的用户 access_token。凭据不足时把供应商错误原样抛出，
    便于在数据源连接测试里看到具体原因。

环境变量：
    WEIBO_APP_KEY        应用 App Key，作为 source 参数
    WEIBO_APP_SECRET     应用 App Secret
    WEIBO_ACCESS_TOKEN   OAuth2 授权得到的用户 access_token（可选）
"""
import json
import os

import requests

from app.integrations import live_reads

TOPIC_SEARCH_URL = "https://api.weibo.com/2/search/topics.json"
DEFAULT_COUNT = 20
MAX_COUNT = 100
REQUEST_TIMEOUT = 15

_ERROR_HINTS = {
    10006: "缺少 appkey（source 参数）",
    21321: "应用未通过开放平台审核，接口暂被限制",
    21324: "App Secret 与 App Key 不匹配",
    21327: "access_token 已过期",
    21332: "access_token 无效",
    20016: "请求过于频繁，已被限流",
}


def _app_key():
    return (os.environ.get("WEIBO_APP_KEY") or "").strip()


def _access_token():
    return (os.environ.get("WEIBO_ACCESS_TOKEN") or "").strip()


def _error_message(payload):
    code = payload.get("error_code")
    hint = _ERROR_HINTS.get(int(code)) if str(code).isdigit() else None
    detail = str(payload.get("error") or "").strip()
    if hint:
        return f"微博接口返回 {code}：{hint}" + (f"（{detail}）" if detail else "")
    if detail:
        return f"微博接口返回错误：{detail}"
    return "微博接口返回错误"


def _request(params):
    app_key = _app_key()
    if not app_key:
        raise ValueError("WEIBO_APP_KEY 未配置")
    query = {**params, "source": app_key}
    token = _access_token()
    if token:
        query["access_token"] = token
    # 微博出错时返回非 2xx 且错误码在响应体里，故不使用 request_json 的抛错语义
    session = requests.Session()
    session.trust_env = False
    try:
        response = session.get(
            TOPIC_SEARCH_URL,
            params=query,
            timeout=REQUEST_TIMEOUT,
            allow_redirects=False,
            headers={"Accept": "application/json"},
        )
    finally:
        session.close()
    if 300 <= response.status_code < 400:
        raise ValueError("微博接口返回重定向")
    if len(response.content or b"") > live_reads.MAX_BYTES:
        raise ValueError("微博接口返回内容过大")
    try:
        payload = json.loads(response.content.decode("utf-8"))
    except (TypeError, ValueError):
        raise ValueError("微博接口返回格式异常")
    if not isinstance(payload, dict):
        raise ValueError("微博接口返回格式异常")
    if payload.get("error_code") not in (None, 0, "0"):
        raise ValueError(_error_message(payload))
    return payload


def _records(payload, keywords):
    rows = payload.get("statuses") or payload.get("topics") or []
    records = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        identifier = row.get("id") or row.get("idstr") or row.get("topic_id") or ""
        text = str(row.get("text") or row.get("topic_name") or row.get("name") or "")
        user = row.get("user") or {}
        records.append({
            "entity_type": "weibo_topic",
            "entity_id": str(identifier or text[:32]),
            "metric_key": "weibo_topic",
            "value_json": {
                "keywords": keywords,
                "text": text,
                "author": str(user.get("screen_name") or ""),
                "reposts_count": row.get("reposts_count"),
                "comments_count": row.get("comments_count"),
                "attitudes_count": row.get("attitudes_count"),
                "created_at": str(row.get("created_at") or ""),
                "url": f"https://m.weibo.cn/detail/{identifier}" if identifier else "",
            },
            "confidence": 65,
        })
    return records


def search_topics(parameters):
    keywords = (
        parameters.get("keywords")
        or parameters.get("query")
        or parameters.get("q")
        or ""
    ).strip()
    if not keywords:
        raise ValueError("搜索关键词不能为空")
    try:
        count = int(parameters.get("count") or DEFAULT_COUNT)
    except (TypeError, ValueError):
        count = DEFAULT_COUNT
    try:
        page = int(parameters.get("page") or 1)
    except (TypeError, ValueError):
        page = 1
    payload = _request({
        "q": keywords,
        "count": min(max(count, 1), MAX_COUNT),
        "page": max(page, 1),
    })
    return {
        "asset_type": "search_results",
        "source_uri": TOPIC_SEARCH_URL,
        "operation": "topic_search",
        "raw_payload": payload,
        "records": _records(payload, keywords),
    }


def connection_test():
    return _request({"q": "演唱会", "count": 1, "page": 1})
