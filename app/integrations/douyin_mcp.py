"""抖音开放平台 MCP 适配：Bing 搜索（只读）。

抖音 MCP Server 采用旧版 SSE 传输：
    1. GET /sse?token=<client_token> 建立事件流
    2. 服务端下发 endpoint 事件，给出 JSON-RPC 的 POST 地址
    3. POST 请求体到该地址，响应通过 SSE 事件流返回

client_token 只有 2 小时有效期，这里做进程内缓存与自动续期。

环境变量：
    DOUYIN_CLIENT_KEY     应用 Client Key
    DOUYIN_CLIENT_SECRET  应用 Client Secret
"""
import json
import os
import time
from urllib.parse import quote, urljoin

import requests

from app.integrations import live_reads

MCP_SERVER_URL = "https://open.douyin.com/sse"
CLIENT_TOKEN_URL = "https://open.douyin.com/oauth/client_token/"
BING_SEARCH_TOOL = "bing_search"
DEFAULT_PROTOCOL_VERSION = "2025-03-26"
REQUEST_TIMEOUT = 20

_token_cache = {"value": "", "expires_at": 0.0}


def _client_credentials():
    return (
        (os.environ.get("DOUYIN_CLIENT_KEY") or "").strip(),
        (os.environ.get("DOUYIN_CLIENT_SECRET") or "").strip(),
    )


def fetch_client_token(force=False):
    """获取并缓存 client_token，过期前 2 分钟自动续期。"""
    client_key, client_secret = _client_credentials()
    if not client_key or not client_secret:
        raise ValueError("DOUYIN_CLIENT_KEY 与 DOUYIN_CLIENT_SECRET 未配置")
    now = time.time()
    if not force and _token_cache["value"] and _token_cache["expires_at"] > now + 120:
        return _token_cache["value"]
    payload, _ = live_reads.request_json(
        "POST",
        CLIENT_TOKEN_URL,
        data={
            "client_key": client_key,
            "client_secret": client_secret,
            "grant_type": "client_credential",
        },
        timeout=10,
    )
    data = (payload or {}).get("data") or {}
    token = (data.get("access_token") or "").strip()
    if not token or data.get("error_code") not in (0, None):
        raise ValueError("抖音 client_token 获取失败")
    _token_cache["value"] = token
    _token_cache["expires_at"] = now + int(data.get("expires_in") or 7200)
    return token


def _iter_events(response):
    """解析 SSE 事件流，产出 {"event": ..., "data": ...}。"""
    event = None
    data_lines = []
    for raw in response.iter_lines(decode_unicode=True):
        if raw is None:
            continue
        line = raw.decode("utf-8") if isinstance(raw, bytes) else raw
        if line == "":
            if data_lines:
                yield {"event": event, "data": "\n".join(data_lines),
                       "lines": list(data_lines)}
            event = None
            data_lines = []
            continue
        if line.startswith(":"):
            continue
        if line.startswith("event:"):
            event = line[len("event:"):].strip()
        elif line.startswith("data:"):
            value = line[len("data:"):]
            if value.startswith(" "):
                value = value[1:]
            data_lines.append(value)
        elif line.startswith("id:") or line.startswith("retry:"):
            continue
        elif data_lines:
            # 网关下发的中文 JSON 可能含未转义换行，续行需要并回 data
            data_lines.append(line)


def _decode_event(event):
    """把 SSE 事件还原成 JSON 对象。

    网关会把长报文拆成多个 data 行，按 SSE 规范用换行拼接可能落在字符串
    内部导致解析失败，因此再退回直接拼接一次。
    """
    for candidate in (event.get("data") or "", "".join(event.get("lines") or [])):
        try:
            # 网关返回的中文内容含未转义控制字符，需关闭 strict 校验
            return json.loads(candidate, strict=False)
        except ValueError:
            continue
    return None


class _McpSseSession:
    """一个已建立 SSE 流的 MCP 会话。"""

    def __init__(self, token):
        self.stream_url = f"{MCP_SERVER_URL}?token={quote(token, safe='')}"
        self.session = requests.Session()
        self.session.trust_env = False
        self.response = None
        self.post_url = ""
        self.events = None
        # 抖音网关会主动下发 ping 且 id 从 1 递增，请求 id 从 1000 起避免撞号
        self.counter = 1000

    def __enter__(self):
        self.response = self.session.get(
            self.stream_url,
            headers={"Accept": "text/event-stream", "Cache-Control": "no-cache"},
            stream=True,
            timeout=REQUEST_TIMEOUT,
            allow_redirects=False,
        )
        self.response.raise_for_status()
        # 响应头未声明 charset，requests 会按 latin-1 解码导致中文乱码
        self.response.encoding = "utf-8"
        self.events = _iter_events(self.response)
        for event in self.events:
            if event["event"] == "endpoint":
                self.post_url = urljoin(self.stream_url, event["data"].strip())
                break
        if not self.post_url:
            raise ValueError("MCP 未返回消息端点")
        return self

    def __exit__(self, exc_type, exc, tb):
        if self.response is not None:
            self.response.close()
        self.session.close()
        return False

    def rpc(self, method, params=None, notification=False):
        body = {"jsonrpc": "2.0", "method": method}
        if not notification:
            self.counter += 1
            body["id"] = self.counter
        if params is not None:
            body["params"] = params
        response = self.session.post(
            self.post_url, json=body, timeout=REQUEST_TIMEOUT,
        )
        response.raise_for_status()
        if notification:
            return {}
        direct = None
        if (response.content or b"").strip():
            try:
                direct = response.json()
            except ValueError:
                direct = None
        if (
            isinstance(direct, dict)
            and direct.get("id") == self.counter
            and not direct.get("method")
        ):
            if "error" in direct:
                raise ValueError("MCP 协议请求失败")
            return direct.get("result") or {}
        deadline = time.monotonic() + REQUEST_TIMEOUT
        for event in self.events:
            if time.monotonic() > deadline:
                raise ValueError("MCP 响应超时")
            if event["event"] not in (None, "message"):
                continue
            payload = _decode_event(event)
            if not isinstance(payload, dict):
                continue
            if payload.get("method"):
                # 服务端主动请求（keepalive ping），跳过，不作为响应匹配
                continue
            if payload.get("id") != self.counter:
                continue
            if "error" in payload:
                raise ValueError("MCP 协议请求失败")
            return payload.get("result") or {}
        raise ValueError("MCP 响应超时")


def _handshake(session):
    initialized = session.rpc("initialize", {
        "protocolVersion": DEFAULT_PROTOCOL_VERSION,
        "capabilities": {},
        "clientInfo": {"name": "ip-actor-platform", "version": "1.0"},
    })
    session.rpc("notifications/initialized", notification=True)
    return initialized


def _with_session(action):
    token = fetch_client_token()
    try:
        with _McpSseSession(token) as session:
            _handshake(session)
            return action(session)
    except ValueError:
        # token 可能提前失效，强制刷新后重试一次
        with _McpSseSession(fetch_client_token(force=True)) as session:
            _handshake(session)
            return action(session)


def _records_from_result(result, keywords):
    records = []
    for item in (result or {}).get("content") or []:
        if item.get("type") != "text":
            continue
        try:
            # 摘要里可能含未转义换行，需关闭 strict 校验
            parsed = json.loads(item.get("text") or "", strict=False)
        except (TypeError, ValueError):
            continue
        rows = parsed.get("results") if isinstance(parsed, dict) else parsed
        for row in rows or []:
            if not isinstance(row, dict):
                continue
            link = str(row.get("url") or row.get("link") or "")
            title = str(row.get("title") or row.get("name") or "")
            records.append({
                "entity_type": "search_result",
                "entity_id": link or str(row.get("id") or title),
                "metric_key": "bing_search_result",
                "value_json": {
                    "keywords": keywords,
                    "title": title,
                    "url": link,
                    "summary": str(
                        row.get("snippet")
                        or row.get("summary")
                        or row.get("description")
                        or ""
                    ),
                },
                "confidence": 70,
            })
    return records


def fetch_bing_search(parameters):
    keywords = (
        parameters.get("keywords")
        or parameters.get("query")
        or parameters.get("q")
        or ""
    ).strip()
    if not keywords:
        raise ValueError("搜索关键词不能为空")
    arguments = {"query": keywords}
    for name in ("count", "offset"):
        if parameters.get(name) not in (None, ""):
            arguments[name] = int(parameters[name])
    result = _with_session(lambda session: session.rpc("tools/call", {
        "name": BING_SEARCH_TOOL,
        "arguments": arguments,
    }))
    return {
        "asset_type": "search_results",
        "source_uri": MCP_SERVER_URL,
        "operation": BING_SEARCH_TOOL,
        "raw_payload": result,
        "records": _records_from_result(result, keywords),
    }


def connection_test():
    tools = _with_session(
        lambda session: session.rpc("tools/list").get("tools") or [],
    )
    if not any(item.get("name") == BING_SEARCH_TOOL for item in tools):
        raise ValueError("Bing 搜索工具未开通")
    return tools
