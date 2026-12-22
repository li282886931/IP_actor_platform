"""Import attributable rankings and refresh reviewable public artist profiles."""
import json
import logging
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import requests

from app.integrations.baidu_search import fetch_baidu_search
from app.integrations.connectors import resolve_connector_credential
from app.models import Artist
from app.models.commerce import ArtistRankingEntry


LIMITS = {"solo": 1000, "band": 500, "group": 200}
CHINA = ZoneInfo("Asia/Shanghai")
LOG = logging.getLogger(__name__)


def load_snapshot(path):
    snapshot = json.loads(Path(path).read_text(encoding="utf-8"))
    as_of = date.fromisoformat(snapshot["as_of"])
    if as_of > datetime.now(CHINA).date():
        raise ValueError("Ranking date is in the future")
    sources, entries = snapshot["sources"], snapshot["entries"]
    ranks = {kind: set() for kind in LIMITS}
    identities, mapped_ids, names = set(), set(), set()
    for kind in LIMITS:
        source = sources[kind]
        url = urlsplit(source["url"])
        if url.scheme != "https" or not url.hostname or not source["methodology"].strip():
            raise ValueError("Ranking needs an HTTPS source and documented methodology")
    for row in entries:
        kind, rank, key, name = (row[field] for field in ("kind", "rank", "key", "name"))
        artist_id = row.get("artist_id")
        if (kind not in ranks or type(rank) is not int or not 1 <= rank <= LIMITS[kind]
                or rank in ranks[kind] or not isinstance(key, str) or not 1 <= len(key.strip()) <= 128
                or key != key.strip() or key.casefold() in identities
                or not isinstance(name, str) or not 1 <= len(name.strip()) <= 255
                or name != name.strip() or (name.casefold() in names and not artist_id)
                or (artist_id is not None and (type(artist_id) is not int or artist_id < 1 or artist_id in mapped_ids))):
            raise ValueError("Invalid or duplicate ranking entry")
        ranks[kind].add(rank)
        identities.add(key.casefold())
        names.add(name.casefold())
        if artist_id:
            mapped_ids.add(artist_id)
    if any(ranks[kind] != set(range(1, len(group) + 1)) for kind, group in ranks.items()):
        raise ValueError("Ranks must be consecutive within each category")
    if not entries:
        raise ValueError("Empty ranking snapshot")
    return snapshot, as_of


def sync_snapshot(db, snapshot, as_of):
    existing = {row.source_key: row for row in db.query(ArtistRankingEntry).with_for_update()}
    if existing and as_of < max(row.ranking_date for row in existing.values()):
        raise ValueError("Ranking snapshot is older than the imported ranking")
    claimed = {row.artist_id for row in existing.values()}
    captured = datetime.now(CHINA).isoformat()
    active = set()
    for item in snapshot["entries"]:
        key, name, kind, rank = (item[field] for field in ("key", "name", "kind", "rank"))
        row = existing.get(key)
        explicit_id = item.get("artist_id")
        if row:
            artist = db.get(Artist, row.artist_id)
            if explicit_id and explicit_id != artist.id:
                raise ValueError("Cannot remap an existing ranking identity")
        else:
            artist = db.get(Artist, explicit_id) if explicit_id else None
            if explicit_id and not artist:
                raise ValueError("Mapped artist does not exist")
            if not explicit_id and db.query(Artist.id).filter(Artist.name == name).first():
                raise ValueError(f"Explicit artist_id required for existing name: {name}")
            if artist and artist.id in claimed:
                raise ValueError("An artist can only occupy one ranking slot")
            if artist is None:
                artist = Artist(name=name)
                db.add(artist)
                db.flush()
            row = ArtistRankingEntry(source_key=key, artist_id=artist.id)
            db.add(row)
            claimed.add(artist.id)
        active.add(key)
        source = snapshot["sources"][kind]
        ranking = {"kind": kind, "rank": rank, "target_size": LIMITS[kind], "as_of": as_of.isoformat(),
                   "source_url": source["url"], "methodology": source["methodology"],
                   "verification_status": "needs_review"}
        profile = dict(artist.profile or {})
        previous = profile.get("public_ranking") or {}
        if {k: previous.get(k) for k in ranking} != ranking:
            profile["public_ranking"] = {**ranking, "captured_at": captured}
            artist.profile = profile
        row.ranking_date, row.display_name, row.active = as_of, name, True
    for key, row in existing.items():
        if row.active and key not in active:
            row.active = False
            artist = db.get(Artist, row.artist_id)
            artist.profile = {k: v for k, v in (artist.profile or {}).items() if k != "public_ranking"}
    db.commit()


def refresh_profiles(db, credential, day, *, daily_limit, refresh_days, search=fetch_baidu_search):
    used = db.query(ArtistRankingEntry).filter_by(last_attempt_date=day).count()
    rows = (db.query(ArtistRankingEntry).filter(
        ArtistRankingEntry.active.is_(True),
        (ArtistRankingEntry.last_attempt_date.is_(None)) | (ArtistRankingEntry.last_attempt_date < day),
        (ArtistRankingEntry.last_success_date.is_(None)) |
        (ArtistRankingEntry.last_success_date <= day - timedelta(days=refresh_days)),
    ).order_by(ArtistRankingEntry.last_attempt_date, ArtistRankingEntry.id)
        .limit(max(0, daily_limit - used)).all())
    for row in rows:
        row.last_attempt_date = day
        db.commit()  # Reserve quota before making the request, including failed requests.
        artist = db.get(Artist, row.artist_id)
        profile = dict(artist.profile or {})
        kind = {"solo": "艺人", "band": "乐队", "group": "音乐组合"}[profile["public_ranking"]["kind"]]
        try:
            payload = search(credential, {"query": f'"{row.display_name}" {kind} 官方简介 代表作品 成员 演出巡演 最新公告',
                                          "artist": row.display_name, "top_k": 10})
        except (requests.RequestException, ValueError):
            LOG.warning("Public artist profile refresh failed for artist_id=%s", row.artist_id)
            break
        references = {item["source_url"]: item for item in profile.get("public_references", [])}
        matched = set()
        for record in payload["records"]:
            item = record["value_json"]
            if row.display_name.casefold() not in (item["title"] + item["summary"]).casefold():
                continue
            matched.add(item["source_url"])
            current = {key: item[key] for key in (
                "source_url", "title", "summary", "published_at", "captured_at",
                "artist", "city", "performance", "verification_status")}
            current["summary"] = current["summary"][:1200]
            previous = references.get(current["source_url"], {})
            if any(previous.get(key) != value for key, value in current.items() if key != "captured_at"):
                references[current["source_url"]] = current
        profile["public_references"] = sorted(references.values(), key=lambda item: item["captured_at"], reverse=True)[:50]
        profile["public_collection"] = {"checked_on": day.isoformat(), "matched_sources": len(matched),
                                        "verification_status": "needs_review"}
        artist.profile = profile
        row.last_success_date = day
        db.commit()
    return len(rows)


def run_artist_collection(db):
    path = os.environ.get("ARTIST_RANKING_SNAPSHOT", "").strip()
    if not path:
        return
    snapshot, as_of = load_snapshot(path)
    sync_snapshot(db, snapshot, as_of)
    ref = os.environ.get("ARTIST_PUBLIC_SEARCH_CREDENTIAL_REF", "").strip()
    credential = resolve_connector_credential("baidu_search", ref) if ref else ""
    if credential:
        refresh_profiles(db, credential, datetime.now(CHINA).date(),
                         daily_limit=max(0, min(40, int(os.environ.get("ARTIST_PUBLIC_DAILY_LIMIT", "30")))),
                         refresh_days=max(1, int(os.environ.get("ARTIST_PUBLIC_REFRESH_DAYS", "60"))))
