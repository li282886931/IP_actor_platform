"""Collect public references that mention any individual project keyword."""
from concurrent.futures import ThreadPoolExecutor
import re
import unicodedata

import requests


def _normalize(value):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", value or "").casefold())


def fetch_keyword_matches(fetch, credential, parameters, keywords):
    terms = [(word, _normalize(word)) for word in keywords[:4] if _normalize(word)]
    if not terms:
        raise ValueError("No project search terms")

    def search(term):
        try:
            return fetch(credential, {**parameters, "query": term, "top_k": 5})
        except (requests.RequestException, ValueError, TypeError, KeyError, OSError):
            return None

    with ThreadPoolExecutor(max_workers=len(terms)) as workers:
        results = list(workers.map(search, (term for term, _ in terms)))
    successful = [result for result in results if result is not None]
    if not successful:
        raise ValueError("Project searches failed")

    by_url = {}
    for result in successful:
        for record in result["records"]:
            value = record["value_json"]
            url = value["source_url"]
            title, summary = (_normalize(value.get(field)) for field in ("title", "summary"))
            matches = [word for word, normalized in terms if normalized in title or normalized in summary]
            if not matches:
                continue
            previous = by_url.get(url)
            if previous is None or len(previous["value_json"]["matched_keywords"]) < len(matches):
                by_url[url] = {**record, "value_json": {**value, "matched_keywords": matches},
                               "lineage": {**record["lineage"], "matched_keywords": matches}}
    records = sorted(by_url.values(), key=lambda row: (-len(row["value_json"]["matched_keywords"]),
                                                       row["value_json"]["source_url"]))
    coverage = {"keywords": [word for word, _ in terms], "succeeded": len(successful),
                "failed": len(terms) - len(successful)}
    first = successful[0]
    return {"asset_type": first["asset_type"], "source_uri": first["source_uri"],
            "operation": first["operation"], "status": "needs_review", "records": records,
            "search_coverage": coverage,
            "search_summary": f"检索 {len(terms)} 个关键词，保留 {len(records)} 条命中资料，待核验。",
            "raw_payload": {"match_mode": "any_keyword",
                            "references": sorted(row["lineage"]["reference_hash"] for row in records)}}
