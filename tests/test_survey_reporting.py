import copy
import csv
import importlib.util
from datetime import datetime
from io import BytesIO, StringIO

import pytest

from test_collaboration import collaboration
from test_surveys import config, create, publish
from app.models.surveys import (
    SurveyAnswer, SurveyAudit, SurveyParticipant, SurveySubmission,
)


@pytest.fixture
def reporting(collaboration):
    client, sessions, ids, *_ = collaboration
    original = list(client.app.router.routes)
    if importlib.util.find_spec("app.routes.survey_reporting"):
        from app.routes.survey_reporting import router
        if not any(getattr(route, "path", None) == "/surveys/{survey_id}/stats"
                   or getattr(route, "original_router", None) is router for route in original):
            client.app.include_router(router)
    questions = [
        *config()["questions"],
        {"id": "multi", "type": "multiple", "title": "Styles", "required": False,
         "options": [{"id": "a", "label": "=Old label"}, {"id": "b", "label": "B"}]},
        {"id": "text", "type": "short_text", "title": "=Unsafe title", "required": False},
        {"id": "num", "type": "number", "title": "Number", "required": False},
        {"id": "rating", "type": "rating", "title": "Rating", "required": False},
        {"id": "long", "type": "long_text", "title": "Long", "required": False},
    ]
    row = publish(client, ids, create(client, ids, questions=questions, phone_limit=10))
    with sessions() as db:
        p = SurveyParticipant(survey_id=row["id"], phone_digest="digest-one",
                              masked_phone="138****0001", submission_count=3)
        p2 = SurveyParticipant(survey_id=row["id"], phone_digest="digest-two",
                               masked_phone="138****0002", submission_count=1)
        db.add_all([p, p2])
        db.flush()
        specs = [
            (p, "valid", {"q1": "a", "multi": ["a", "b"], "text": "=1+1", "num": 2,
                          "rating": 4, "long": " \t@SUM(A1)"}),
            (p, "valid", {"q1": "b", "multi": ["b"], "num": 4, "rating": 2}),
            (p2, "valid", {"q1": "a"}),
            (p, "invalid", {"q1": "b", "multi": ["a"], "num": 100}),
        ]
        submission_ids = []
        for index, (participant, status, answers) in enumerate(specs):
            submission = SurveySubmission(
                survey_id=row["id"], participant_id=participant.id, version=1,
                submission_key=f"seed-{index}", content_digest=f"content-{index}",
                status=status, receipt={"private": "never-export"}, phone_verified=index == 0,
                submitted_at=datetime(2026, 11, 25, 12, index),
            )
            db.add(submission)
            db.flush()
            submission_ids.append(submission.id)
            db.add_all([SurveyAnswer(submission_id=submission.id, question_id=q, value=value)
                        for q, value in answers.items()])
        db.commit()
    yield client, sessions, ids, row, submission_ids
    client.app.router.routes[:] = original


def get(reporting, path, **params):
    client, _, ids, row, _ = reporting
    return client.get(f'/surveys/{row["id"]}/{path}', headers=ids["b_user"][0], params=params)


def test_stats_unique_people_and_answered_denominator(reporting):
    response = get(reporting, "stats")
    assert response.status_code == 200, response.text
    stats = response.json()["data"]
    assert (stats["valid_count"], stats["invalid_count"], stats["participant_count"]) == (3, 1, 2)
    questions = {q["id"]: q for q in stats["questions"]}
    multi = questions["multi"]
    assert (multi["answered_count"], multi["skipped_count"]) == (2, 1)
    assert [(o["count"], o["percentage"]) for o in multi["options"]] == [(1, 50), (2, 100)]
    assert questions["num"]["average"] == 3
    assert questions["rating"]["average"] == 3
    assert questions["text"]["values"] == ["=1+1"]
    assert get(reporting, "stats", status="invalid").json()["data"]["participant_count"] == 1


def test_latest_stats_and_old_snapshot_labels(reporting):
    client, _, ids, row, _ = reporting
    changed = copy.deepcopy(row["draft_config"])
    changed["questions"][1]["title"] = "New styles"
    changed["questions"][1]["options"][0]["label"] = "New label"
    edited = client.patch(f'/surveys/{row["id"]}', headers=ids["b_user"][0],
                          json={"revision": row["revision"], "config": changed}).json()["data"]
    publish(client, ids, edited)
    stats = get(reporting, "stats").json()["data"]
    assert stats["valid_count"] == stats["invalid_count"] == stats["participant_count"] == 0
    assert stats["questions"][1]["title"] == "New styles"
    assert stats["questions"][1]["answered_count"] == 0
    old = get(reporting, "stats", version=1).json()["data"]
    assert old["questions"][1]["options"][0]["label"] == "=Old label"
    assert get(reporting, "submissions").json()["data"]["total"] == 3
    export = get(reporting, "export", version=1).content.decode("utf-8-sig")
    assert "Old label" in export and "New label" not in export


def test_submission_list_status_time_and_privacy(reporting):
    response = get(reporting, "submissions", status="all",
                   start_at="2026-11-25T20:01:00+08:00", end_at="2026-11-25T12:02:00Z")
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["total"] == 2
    item = data["items"][0]
    assert item["masked_phone"].startswith("138****")
    assert item["answers"]["q1"] == "a"
    assert not {"receipt", "content_digest", "phone_digest", "participant_id"} & item.keys()
    assert get(reporting, "submissions", status="invalid").json()["data"]["total"] == 1
    assert get(reporting, "submissions", version=1).json()["data"]["total"] == 3


@pytest.mark.parametrize("params", [
    {"status": "pending"}, {"version": 0}, {"version": 99},
    {"start_at": "bad"}, {"start_at": "2026-11-26", "end_at": "2026-11-25"},
])
def test_bad_filters_rejected(reporting, params):
    for path in ("stats", "submissions", "export"):
        assert get(reporting, path, **params).status_code == 422


def test_invalidation_audited_and_never_refunds(reporting):
    client, sessions, ids, row, submission_ids = reporting
    url = f'/surveys/{row["id"]}/submissions/{submission_ids[0]}'
    response = client.patch(url, headers=ids["b_user"][0],
                            json={"status": "invalid", "reason": " Duplicate response "})
    assert response.status_code == 200, response.text
    assert response.json()["data"]["status"] == "invalid"
    with sessions() as db:
        submission = db.get(SurveySubmission, submission_ids[0])
        assert submission.invalid_reason == "Duplicate response"
        assert db.get(SurveyParticipant, submission.participant_id).submission_count == 3
        audit = db.query(SurveyAudit).filter_by(survey_id=row["id"], action="invalidate").one()
        assert audit.details["submission_id"] == submission.id
        assert audit.details["reason"] == "Duplicate response"
    assert get(reporting, "stats").json()["data"]["valid_count"] == 2
    assert get(reporting, "submissions").json()["data"]["total"] == 2
    assert client.patch(url, headers=ids["b_user"][0],
                        json={"status": "valid", "reason": "restore"}).status_code == 422
    assert client.patch(url, headers=ids["b_user"][0],
                        json={"status": "invalid", "reason": "  "}).status_code == 422


@pytest.mark.parametrize("format", ["csv", "xlsx"])
def test_exports_snapshot_labels_masking_formula_safety_and_audit(reporting, format):
    response = get(reporting, "export", format=format, version=1)
    assert response.status_code == 200, response.text
    assert f".{format}" in response.headers["content-disposition"]
    if format == "csv":
        cells = list(csv.reader(StringIO(response.content.decode("utf-8-sig"))))
        flattened = [cell for row in cells for cell in row]
        assert "'=1+1" in flattened
        assert any(cell.startswith("'") and "Old label" in cell for cell in flattened)
        assert "'=Unsafe title" in flattened
        assert "' \t@SUM(A1)" in flattened
    else:
        from openpyxl import load_workbook
        workbook = load_workbook(BytesIO(response.content))
        sheet = workbook.active
        flattened = [cell.value for row in sheet for cell in row]
        assert "=1+1" in flattened and "=Unsafe title" in flattened
        assert all(cell.data_type != "f" for row in sheet for cell in row)
        assert next(cell for row in sheet for cell in row if cell.value == "=1+1").data_type == "s"
    assert "138****0001" in flattened
    assert not any("digest" in str(cell) or "never-export" in str(cell) for cell in flattened)
    _, sessions, _, row, _ = reporting
    with sessions() as db:
        audit = db.query(SurveyAudit).filter_by(survey_id=row["id"], action="export").one()
        assert audit.details["format"] == format
        assert audit.details["count"] == 3


def test_reporting_owner_tenant_and_submission_scope(reporting):
    client, sessions, ids, row, submission_ids = reporting
    for path in ("stats", "submissions", "export"):
        url = f'/surveys/{row["id"]}/{path}'
        assert client.get(url).status_code == 401
        for account in ("root", "c_user", "brand_user"):
            assert client.get(url, headers=ids[account][0]).status_code == 403
    from app.models import Tenant, TenantMember, User
    with sessions() as db:
        db.query(User).filter_by(account="brand_user").one().group_code = "Organizer"
        tenant = Tenant(name="Other reporting", status="active")
        db.add(tenant)
        db.flush()
        db.add(TenantMember(tenant_id=tenant.id, user_id=ids["b_user"][1]["user"]["id"]))
        db.commit()
        tenant_id = tenant.id
    for path in ("stats", "submissions", "export"):
        url = f'/surveys/{row["id"]}/{path}'
        assert client.get(url, headers=ids["brand_user"][0]).status_code == 404
        assert client.get(url, headers={**ids["b_user"][0],
                          "X-Tenant-Id": str(tenant_id)}).status_code == 404
    other = publish(client, ids, create(client, ids))
    assert client.patch(f'/surveys/{other["id"]}/submissions/{submission_ids[0]}',
                        headers=ids["b_user"][0],
                        json={"status": "invalid", "reason": "wrong survey"}).status_code == 404


def test_draft_empty_reporting_and_invalid_export_format(reporting):
    client, _, ids, _, _ = reporting
    draft = create(client, ids)
    response = client.get(f'/surveys/{draft["id"]}/stats', headers=ids["b_user"][0])
    assert response.status_code == 200
    assert response.json()["data"] == {
        "valid_count": 0, "invalid_count": 0, "participant_count": 0, "questions": [],
    }
    assert get(reporting, "export", format="pdf").status_code == 422


def test_repeated_invalidation_does_not_duplicate_audit(reporting):
    client, sessions, ids, row, submission_ids = reporting
    url = f'/surveys/{row["id"]}/submissions/{submission_ids[0]}'
    body = {"status": "invalid", "reason": "Duplicate"}
    first = client.patch(url, headers=ids["b_user"][0], json=body)
    assert first.status_code == 200
    assert client.patch(url, headers=ids["b_user"][0], json=body).json() == first.json()
    assert client.patch(url, headers=ids["b_user"][0],
                        json={**body, "reason": "Changed"}).status_code == 409
    with sessions() as db:
        assert db.query(SurveyAudit).filter_by(survey_id=row["id"], action="invalidate").count() == 1


def test_populated_versions_never_mix_stats_or_export_labels(reporting):
    client, sessions, ids, row, _ = reporting
    changed = copy.deepcopy(row["draft_config"])
    changed["questions"][1]["options"][0]["label"] = "New label"
    edited = client.patch(f'/surveys/{row["id"]}', headers=ids["b_user"][0],
                          json={"revision": row["revision"], "config": changed}).json()["data"]
    publish(client, ids, edited)
    with sessions() as db:
        participant = db.query(SurveyParticipant).filter_by(survey_id=row["id"]).first()
        submission = SurveySubmission(
            survey_id=row["id"], participant_id=participant.id, version=2,
            submission_key="v2", content_digest="v2-digest", receipt={},
            submitted_at=datetime(2026, 11, 25, 13),
        )
        db.add(submission)
        db.flush()
        db.add(SurveyAnswer(submission_id=submission.id, question_id="multi", value=["a"]))
        db.commit()
    latest = get(reporting, "stats").json()["data"]
    assert latest["valid_count"] == latest["participant_count"] == 1
    assert latest["invalid_count"] == 0
    assert latest["questions"][1]["options"][0]["count"] == 1
    assert latest["questions"][1]["options"][0]["label"] == "New label"
    old = get(reporting, "stats", version=1).json()["data"]
    assert old["valid_count"] == 3
    assert old["questions"][1]["options"][0]["label"] == "=Old label"
    rows = list(csv.reader(StringIO(get(reporting, "export").content.decode("utf-8-sig"))))
    assert len(rows) == 5
    old_column = rows[0].index("v1: Styles")
    new_column = rows[0].index("v2: Styles")
    assert rows[1][old_column] == ""
    assert rows[1][new_column] == "New label"
    assert rows[2][old_column] != "" or rows[3][old_column] != ""
    assert all(row[new_column] == "" for row in rows[2:])


def test_stats_and_exports_use_same_normalized_time_window(reporting):
    params = {"start_at": "2026-11-25T20:01:00+08:00",
              "end_at": "2026-11-25T12:02:00Z", "status": "all"}
    stats = get(reporting, "stats", **params).json()["data"]
    assert (stats["valid_count"], stats["invalid_count"], stats["participant_count"]) == (2, 0, 2)
    rows = list(csv.reader(StringIO(
        get(reporting, "export", **params).content.decode("utf-8-sig"))))
    assert len(rows) == 3
