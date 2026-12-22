"""Baidu Qianfan raw web search; public evidence always requires review."""
import re
import hashlib
import json
from datetime import datetime, timezone
from urllib.parse import urlsplit

from app.integrations import live_reads


SEARCH_URL = "https://qianfan.baidubce.com/v2/ai_search/web_search"


def _allowed_domains(value):
    if value is None:
        return None
    if not isinstance(value, list):
        raise ValueError("Invalid allowed domains")
    domains = []
    for domain in value:
        normalized = domain.strip().lower() if isinstance(domain, str) else ""
        if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+", normalized):
            raise ValueError("Invalid allowed domains")
        domains.append(normalized)
    return tuple(sorted(set(domains)))


def _host_is_allowed(url, allowed_domains):
    host = (urlsplit(url).hostname or "").lower()
    return any(host == domain or host.endswith("." + domain) for domain in allowed_domains)


def fetch_baidu_search(credential, parameters, request_json=None):
    query = parameters.get("query")
    if not credential or not isinstance(query, str) or not query.strip():
        raise ValueError("Search credential and query are required")
    top_k = parameters.get("top_k", 10)
    if type(top_k) is not int or not 1 <= top_k <= 50:
        raise ValueError("Search result limit must be between 1 and 50")
    recency = parameters.get("recency")
    if recency and recency not in {"week", "month", "semiyear", "year"}:
        raise ValueError("Invalid search recency")
    sites = parameters.get("sites", [])
    if not isinstance(sites, list) or any(
        not isinstance(site, str)
        or not re.fullmatch(r"[A-Za-z0-9.-]+", site)
        for site in sites
    ):
        raise ValueError("Invalid search sites")
    allowed_domains = _allowed_domains(parameters.get("allowed_domains"))
    body = {
        "messages": [{"role": "user", "content": query.strip()}],
        "search_source": "baidu_search_v2",
        "edition": "standard",
        "resource_type_filter": [{"type": "web", "top_k": top_k}],
    }
    if sites:
        body["search_filter"] = {"match": {"site": sites}}
    if recency:
        body["search_recency_filter"] = recency
    payload, _ = (request_json or live_reads.request_json)(
        "POST", SEARCH_URL, json=body,
        headers={"Authorization": f"Bearer {credential}", "Content-Type": "application/json"},
        timeout=10,
    )
    if not isinstance(payload, dict) or not isinstance(payload.get("references"), list):
        raise ValueError("Invalid search provider response")
    captured_at = datetime.now(timezone.utc).isoformat()
    references = {}
    for item in payload["references"][:top_k]:
        if not isinstance(item, dict) or not isinstance(item.get("url"), str):
            continue
        url = item["url"].strip()
        try:
            live_reads.origin(url)
        except ValueError:
            continue
        if allowed_domains is not None and not _host_is_allowed(url, allowed_domains):
            continue
        if urlsplit(url).fragment:
            url = url.split("#", 1)[0]
        if url in references:
            continue
        def text(key):
            value = item.get(key)
            if not isinstance(value, str):
                return ""
            for tag in ("think", "reasoning_content"):
                value = re.sub(
                    rf"<{tag}\b[^>]*>.*?(?:</{tag}\s*>|$)", "", value,
                    flags=re.I | re.S,
                )
                value = re.sub(rf"</?{tag}\b[^>]*>", "", value, flags=re.I)
            return value.strip()
        references[url] = live_reads.redact({
            "source_url": url, "title": text("title"),
            "summary": text("content"), "published_at": text("date"),
            "query": query.strip(),
            "artist": parameters.get("artist") or "",
            "city": parameters.get("city") or "",
            "performance": parameters.get("performance") or "",
            "verification_status": "needs_review",
        }, credential)
    ordered = [references[url] for url in sorted(references)]
    return {
        "asset_type": "public_search_results", "source_uri": SEARCH_URL,
        "operation": "web_search", "status": "needs_review",
        # Exclude request IDs, ranking, and capture time from the deduplication hash.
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
                "source_url": item["source_url"],
                "published_at": item["published_at"], "captured_at": captured_at,
                "verification_status": "needs_review",
            },
        } for item in ordered],
    }
