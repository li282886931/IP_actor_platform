import json
from datetime import date

import pytest

from app.services import artist_chart_refresh as chart


LIMITS = {"solo": 1, "band": 1, "group": 1}


def pages():
    for index, page in enumerate(chart.PAGES):
        if index == 0:
            rows = [(i, f"{i:022d}") for i in range(1, 2501)]
        else:
            rows = [(i, f"{i:022d}") for i in range(index * 2500 + 1, (index + 1) * 2500 + 1)]
        yield page, "".join(f'<tr><td>{i}</td><td class="text"><div><a href="artist/{sid}_songs.html">'
                            f'Artist {i}</a></div></td><td>4,000</td>' for i, sid in rows)


def test_selects_new_ranked_identity_but_excludes_collision_and_duplicate_ids():
    aliases = {f"{i:022d}": dict(kind=k, name=n, qid=q) for i, k, n, q in [
        (1, "solo", "Identical Name", "Q1"), (2, "solo", "Solo", "Q2"),
        (3, "band", "Band", "Q2"), (4, "band", "Other Band", "Q4"),
        (5, "group", "Group", "Q5"),
    ]}
    build = chart.build_snapshot({"entries": []}, aliases, date(2026,12,22), LIMITS,
                                 reserved_names={"identicalname": {None}}, fetch=dict(pages()).__getitem__)
    assert [(x["kind"], x["name"], x["original_rank"]) for x in build["entries"]] == [
        ("solo","Solo",2), ("band","Other Band",4), ("group","Group",5)]
    assert build["current_coverage"] == LIMITS


def test_incomplete_source_keeps_the_previous_snapshot(tmp_path, monkeypatch):
    seed = tmp_path / "seed.json"
    ids = tmp_path / "ids.json"
    cache = tmp_path / "cache.json"
    seed.write_text('{"entries":[]}')
    ids.write_text('{}')
    previous = '{"chart_refreshed_on": "2026-12-01", "entries": []}'
    cache.write_text(previous)
    def validate(path):
        return json.loads(path.read_text()), date(2026,12,1)
    with pytest.raises(ValueError, match="incomplete"):
        monkeypatch.setattr(chart, "build_snapshot", lambda *a, **kw: (_ for _ in ()).throw(ValueError("incomplete")))
        chart.refresh_chart(seed, ids, cache, date(2026,12,22), 7, LIMITS, validate, reserved_names={})
    assert cache.read_text() == previous
    assert chart.refresh_chart(seed, ids, cache, date(2026,12,3), 7, LIMITS, validate,
                               reserved_names={}) == cache
