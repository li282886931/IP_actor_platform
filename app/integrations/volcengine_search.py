"""Ark web search citations are public evidence, always pending review."""
import hashlib
import json
import re
from datetime import datetime, timezone
from urllib.parse import urlsplit

from app.integrations import live_reads
from app.integrations.baidu_search import _allowed_domains, _host_is_allowed


SEARCH_URL = "https://ark.cn-beijing.volces.com/api/v3/responses"


def _usage(value):
    """Keep only numeric accounting fields, never provider error/credential text."""
    if isinstance(value, dict):
        return {key: result for key, item in value.items()
                if (result := _usage(item)) is not None}
    return value if type(value) is int and value >= 0 else None


def _text(value):
    if not isinstance(value, str):
        return ""
    for tag in ("think", "reasoning_content"):
        value = re.sub(rf"<{tag}\b[^>]*>.*?(?:</{tag}\s*>|$)", "", value,
                       flags=re.I | re.S)
        value = re.sub(rf"</?{tag}\b[^>]*>", "", value, flags=re.I)
    return value.strip()


def fetch_volcengine_search(credential, parameters, request_json=None):
    query, model = parameters.get("query"), parameters.get("model")
    if not credential or not isinstance(query, str) or not query.strip():
        raise ValueError("Search credential and query are required")
    if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}", model):
        raise ValueError("An enabled Ark model is required")
    limits = {}
    for name, default, maximum in (("top_k", 10, 50), ("max_keyword", 2, 50),
                                    ("max_tool_calls", 1, 10),
                                    ("max_output_tokens", 800, 4096)):
        value = parameters.get(name, default)
        if type(value) is not int or not 1 <= value <= maximum:
            raise ValueError(f"Invalid search limit: {name}")
        limits[name] = value
    allowed_domains = _allowed_domains(parameters.get("allowed_domains"))
    sources = parameters.get('sources', ['doubao'])
    if sources != ['doubao']:
        raise ValueError('This search adapter requires the doubao source')
    body = {
        "model": model, "input": [{"role": "user", "content": [
            {"type": "input_text", "text": query.strip()}]}],
        "tools": [{"type": "web_search", "sources": sources}],
        "max_tool_calls": limits["max_tool_calls"],
        "max_output_tokens": limits["max_output_tokens"],
        "thinking": {"type": "disabled"}, "stream": False, "store": False,
    }
    payload, _ = (request_json or live_reads.request_json)(
        "POST", SEARCH_URL, json=body,
        headers={"Authorization": f"Bearer {credential}", "Content-Type": "application/json"},
        timeout=120,
    )
    if (not isinstance(payload, dict) or payload.get("error")
            or payload.get("status") != "completed"
            or not isinstance(payload.get("output"), list)):
        raise ValueError("Ark search did not complete")
    output = payload["output"]
    searches = [item for item in output if isinstance(item, dict)
                and item.get("type") == "web_search_call"]
    if not searches or any(item.get("status") != "completed" for item in searches):
        raise ValueError("Ark did not complete a web search")
    references = {}
    summaries = []
    for message in output:
        if not isinstance(message, dict) or message.get("type") != "message":
            continue
        content = message.get("content")
        if not isinstance(content, list):
            continue
        for part in content:
            if not isinstance(part, dict) or part.get("type") != "output_text":
                continue
            text = _text(part.get('text'))
            if text:
                summaries.append(text)
            annotations = part.get("annotations")
            if not isinstance(annotations, list):
                continue
            for item in annotations:
                if not isinstance(item, dict) or item.get("type") != "url_citation":
                    continue
                url = item.get("url")
                if not isinstance(url, str):
                    continue
                url = url.strip().split("#", 1)[0]
                try:
                    live_reads.origin(url)
                    parsed = urlsplit(url)
                    if parsed.username or parsed.password:
                        continue
                except ValueError:
                    continue
                if allowed_domains is not None and not _host_is_allowed(url, allowed_domains):
                    continue
                if url in references:
                    continue
                references[url] = live_reads.redact({
                    "source_url": url, "title": _text(item.get("title")),
                    "summary": _text(item.get("summary")),
                    "site_name": _text(item.get("site_name")),
                    "published_at": _text(item.get("publish_time")),
                    "query": query.strip(), "artist": parameters.get("artist") or "",
                    "city": parameters.get("city") or "",
                    "performance": parameters.get("performance") or "",
                    "verification_status": "needs_review",
                }, credential)
    ordered = [references[url] for url in sorted(references)][:limits["top_k"]]
    captured_at = datetime.now(timezone.utc).isoformat()
    return {
        "asset_type": "public_search_results", "source_uri": SEARCH_URL,
        "operation": "web_search", "status": "needs_review",
        "search_summary": live_reads.redact('\n\n'.join(summaries)[:12000], credential),
        "summary_status": "needs_review",
        "usage": _usage(payload.get('usage')) or {},
        "raw_payload": live_reads.redact({"request": body, "references": ordered}, credential),
        "records": [{
            "entity_type": "public_source",
            "entity_id": hashlib.sha256(item["source_url"].encode("utf-8")).hexdigest(),
            "metric_key": "public_search_evidence",
            "value_json": {**item, "captured_at": captured_at},
            "confidence": 50, "record_status": "needs_review",
            "lineage": {
                "reference_hash": hashlib.sha256(json.dumps({
                    key: value for key, value in item.items() if key != "query"
                }, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest(),
                "source_url": item["source_url"], "published_at": item["published_at"],
                "captured_at": captured_at, "verification_status": "needs_review",
            },
        } for item in ordered],
    }
