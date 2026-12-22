import json
from datetime import date

import pytest

from app.models import Artist
from app.models.commerce import ArtistRankingEntry
from app.services.artist_collection import LIMITS, load_snapshot, refresh_profiles, sync_snapshot
from test_main import make_test_client


def snapshot(entries):
    return {"as_of": "2026-12-01", "sources": {
        kind: {"url": "https://example.org/rankings", "methodology": "公开榜单的独立分类排名"} for kind in LIMITS
    }, "entries": entries}


def test_snapshot_rejects_out_of_range_and_duplicate_ranks(tmp_path):
    file = tmp_path / "ranking.json"
    first = {"kind": "band", "name": "乐队一", "rank": 1, "key": "band-1"}
    for second in ({"rank": 501}, {"rank": 1}, {"rank": 3}):
        file.write_text(json.dumps(snapshot([first, {
            **first, **second, "name": "不同乐队", "key": "band-2",
        }])))
        with pytest.raises(ValueError):
            load_snapshot(file)


def test_artist_refresh_is_bounded_deduplicated_and_exposed_as_pending(monkeypatch, tmp_path):
    client, sessions = make_test_client(monkeypatch)
    file = tmp_path / "ranking.json"
    entries = [{"kind": "band", "name": "测试乐队一", "rank": 1, "key": "band-1"},
               {"kind": "band", "name": "测试乐队二", "rank": 2, "key": "band-2"}]
    file.write_text(json.dumps(snapshot(entries)))
    loaded, as_of = load_snapshot(file)
    calls = []

    def search(credential, options):
        calls.append(options["artist"])
        item = {"source_url": "https://example.org/artist", "title": options["artist"],
                "summary": "艺人公开简介", "published_at": "", "captured_at": date.today().isoformat(),
                "artist": options["artist"], "city": "", "performance": "", "verification_status": "needs_review"}
        return {"records": [{"value_json": item}, {"value_json": item}]}

    with sessions() as db:
        sync_snapshot(db, loaded, as_of)
        sync_snapshot(db, loaded, as_of)
        assert db.query(ArtistRankingEntry).count() == 2
        first_day = date(2026, 12, 1)
        second_day = date(2026, 12, 2)
        for day in (first_day, first_day, second_day):
            refresh_profiles(db, "secret", day, daily_limit=1, refresh_days=60, search=search)
        assert calls == ["测试乐队一", "测试乐队二"]
        assert db.query(Artist).filter_by(name="测试乐队一").count() == 1
        first_update = client.get("/artists", params={"q": "测试乐队一"}).json()["data"][0]
        assert first_update["profile"]["public_ranking"]["kind"] == "band"
        assert first_update["profile"]["public_ranking"]["verification_status"] == "needs_review"
        assert len(first_update["profile"]["public_references"]) == 1
        assert first_update["profile"]["public_collection"]["checked_on"] == "2026-12-01"
        assert first_update["profile"]["public_collection"]["matched_sources"] == 1

        sync_snapshot(db, snapshot([{**entries[1], "rank": 1}]), second_day)
        artist = db.query(Artist).filter_by(name="测试乐队一").one()
        assert "public_ranking" not in artist.profile
        assert artist.profile["public_references"]


def test_existing_artist_requires_explicit_mapping(monkeypatch):
    _, sessions = make_test_client(monkeypatch)
    entry = {"kind": "solo", "name": "已有资料艺人", "rank": 1, "key": "solo-1"}
    with sessions() as db:
        artist = Artist(name=entry["name"], heat_score=77, profile={"note": "原资料"})
        db.add(artist)
        db.commit()
        with pytest.raises(ValueError, match="Explicit artist_id"):
            sync_snapshot(db, snapshot([entry]), date(2026, 12, 1))
        db.rollback()
        sync_snapshot(db, snapshot([{**entry, "artist_id": artist.id}]), date(2026, 12, 1))
        assert artist.profile["note"] == "原资料"
        assert artist.heat_score == 77
