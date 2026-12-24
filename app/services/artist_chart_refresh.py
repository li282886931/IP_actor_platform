"""Build a dated roster from public chart positions and verified identity mappings."""
import html
import json
import re
import unicodedata
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile
from time import monotonic

import requests


PAGES = ("listeners.html", "listeners2.html", "listeners3.html", "listeners4.html")
ORIGIN = "https://kworb.net/spotify/"
ROW = re.compile(r'<tr><td>(\d+)</td><td class="text"><div><a href="artist/([A-Za-z0-9]{22})_songs.html">([^<]+)</a></div></td><td>([\d,]+)</td>')


def normalized_name(name):
    value = unicodedata.normalize("NFKD", name).casefold()
    return "".join(c for c in value if c.isalnum())


def fetch_chart(page):
    if page not in PAGES:
        raise ValueError("Unknown artist chart page")
    with requests.Session() as session:
        session.trust_env = False
        with session.get(ORIGIN + page, stream=True, timeout=(8, 12), allow_redirects=False,
                         headers={"User-Agent": "RuiyinMusicResearch/1.0 (https://ruiyinchang.com)"}) as response:
            response.raise_for_status()
            if response.status_code != 200:
                raise ValueError("Unexpected chart response")
            raw = bytearray()
            deadline = monotonic() + 35
            for chunk in response.iter_content(16384):
                raw.extend(chunk)
                if len(raw) > 2_000_000 or monotonic() > deadline:
                    raise ValueError("Artist chart exceeded response limits")
    return raw.decode("utf-8")


def build_snapshot(seed, identities, day, limits, *, reserved_names=None, fetch=fetch_chart):
    counts = dict.fromkeys(limits, 0)
    entries = [dict(row) for row in seed["entries"]]
    seen_ids = set()
    seen_entities = set()
    seen_names = {normalized_name(row["name"]) for row in entries}
    for row in entries:
        counts[row["kind"]] += 1
    chart_ids = set()
    chart_ranks = set()
    added = {kind: [] for kind in limits}
    for index, page in enumerate(PAGES):
        rows = ROW.findall(fetch(page))
        parsed_ranks = [int(row[0]) for row in rows]
        if (not 2400 <= len(rows) <= 2500 or min(parsed_ranks) != index * 2500 + 1
                or max(parsed_ranks) > (index + 1) * 2500 or parsed_ranks != sorted(set(parsed_ranks))):
            raise ValueError("Public chart incomplete or layout changed")
        for rank, sid, label, listeners in rows:
            if sid in chart_ids or rank in chart_ranks:
                raise ValueError("Public chart has overlapping pages")
            chart_ids.add(sid)
            chart_ranks.add(rank)
            identity = identities.get(sid)
            if not identity:
                continue
            kind, qid = identity["kind"], identity["qid"]
            if kind not in counts or counts[kind] == limits[kind] or sid in seen_ids or qid in seen_entities:
                continue
            # Use the catalogued display name, even if a platform changes the credit.
            name = identity["name"]
            normalized = normalized_name(name)
            key = "spotify:" + sid
            if normalized in seen_names or (reserved_names and key not in reserved_names.get(normalized, {key})):
                continue
            seen_ids.add(sid)
            seen_entities.add(qid)
            seen_names.add(normalized)
            counts[kind] += 1
            listeners = int(listeners.replace(",", ""))
            row = {
                "kind": kind, "key": key, "name": name, "rank": counts[kind],
                "original_rank": int(rank), "spotify_monthly_listeners": listeners,
                "identity_url": "https://www.wikidata.org/wiki/" + qid,
                "platform_artist_url": "https://open.spotify.com/artist/" + sid,
                "evidence": {
                    "url": ORIGIN + page, "period": f"{day} 采集快照",
                    "signal": f"Kworb 转录的 Spotify 全球月听众榜第 {int(rank):,} 名 · {listeners:,} 月听众",
                    "methodology": "Spotify 公开榜单仅作热度线索；按稳定平台 ID 与 Wikidata 身份库匹配分类，不代表全网排名或票房。",
                },
            }
            added[kind].append(row)
    if counts != limits:
        raise ValueError(f"Public chart cannot fill configured categories: {counts}")
    # Interleave categories so a daily search batch covers more than one category.
    from itertools import zip_longest
    for batch in zip_longest(*(added[kind] for kind in ("solo", "band", "group"))):
        entries.extend(row for row in batch if row is not None)
    return {**seed, "entries": entries, "as_of": day.isoformat(),
            "chart_refreshed_on": day.isoformat(), "targets": limits, "current_coverage": counts}


def refresh_chart(seed_path, identity_path, cache_path, day, interval, limits, validate, *, reserved_names):
    cache = Path(cache_path)
    if cache.is_file():
        cached, _ = validate(cache)
        if (day - date.fromisoformat(cached["chart_refreshed_on"])).days < interval:
            return cache
    seed, _ = validate(seed_path)
    identities = json.loads(Path(identity_path).read_text(encoding="utf-8"))
    snapshot = build_snapshot(seed, identities, day, limits, reserved_names=reserved_names)
    cache.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=cache.parent, delete=False) as staged:
        path = Path(staged.name)
        try:
            json.dump(snapshot, staged, ensure_ascii=False)
            staged.flush()
            validate(path)
            path.replace(cache)
        finally:
            path.unlink(missing_ok=True)
    return cache
