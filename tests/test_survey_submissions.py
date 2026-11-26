import pytest
from test_collaboration import collaboration
from test_surveys import create, publish


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setenv("SURVEY_SECRET_KEY", "survey-test-secret-" * 4)


def submission(client, row, phone="13800138000", answers=None, key="request-1"):
    url = f'/public/surveys/{row["public_token"]}'
    identity = client.post(url + "/identify", json={"phone": phone, "consent": True}).json()["data"]
    return url, {"version": row["published_version"], "identity_token": identity["identity_token"],
                 "submission_key": key, "answers": answers if answers is not None else {"q1": "a"}}


def test_idempotency_limit_and_receipt_after_pause(collaboration):
    client, sessions, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids))
    url, body = submission(client, row)
    first = client.post(url + "/submissions", json=body)
    assert first.status_code == 200, first.text
    assert client.post(url + "/submissions", json=body).json() == first.json()
    assert client.post(url + "/submissions", json={**body, "submission_key": "new"}).status_code == 409
    assert client.post(url + "/submissions", json={**body, "answers": {"q1": "b"}}).status_code == 409
    client.post(f'/surveys/{row["id"]}/state', headers=ids["b_user"][0],
                json={"revision": row["revision"], "action": "pause"})
    assert client.post(url + "/submissions", json=body).json() == first.json()
    receipt = client.post(url + "/submission-receipts",
                          json={"receipt_token": first.json()["data"]["receipt_token"]})
    assert receipt.json() == first.json()
    from app.models.surveys import SurveyParticipant, SurveySubmission, SurveyAnswer
    with sessions() as db:
        assert db.query(SurveyParticipant).one().submission_count == 1
        assert db.query(SurveySubmission).count() == 1
        assert db.query(SurveyAnswer).count() == 1


@pytest.mark.parametrize("answers", [{}, {"q1": "missing"}, {"q1": ["a"]},
                                     {"q1": "a", "unknown": "anything"}])
def test_invalid_answer_does_not_consume_attempt(collaboration, answers):
    client, sessions, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids))
    url, body = submission(client, row, answers=answers)
    bad = client.post(url + "/submissions", json=body)
    assert bad.status_code == 422, bad.text
    assert client.post(url + "/submissions", json={**body, "answers": {"q1": "a"}}).status_code == 200


def test_cross_survey_identity_and_stale_version(collaboration):
    client, _, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids))
    url, body = submission(client, row)
    another = publish(client, ids, create(client, ids))
    assert client.post(f'/public/surveys/{another["public_token"]}/submissions', json=body).status_code == 401
    row = publish(client, ids, row)
    assert client.post(url + "/submissions", json=body).status_code == 409
    assert client.post(url + "/submissions", json={**body, "version": 2}).status_code == 200


ALL_QUESTIONS = [
    {"id": "multi", "type": "multiple", "title": "多选", "min_select": 1, "max_select": 2,
     "options": [{"id": "a", "label": "甲"}, {"id": "b", "label": "乙"}]},
    {"id": "short", "type": "short_text", "title": "短文", "max_length": 5},
    {"id": "long", "type": "long_text", "title": "长文", "max_length": 10, "required": False},
    {"id": "number", "type": "number", "title": "人数", "min_value": 1, "max_value": 10,
     "integer_only": True},
    {"id": "rating", "type": "rating", "title": "评分", "min_value": 1, "max_value": 5},
]
VALID_ANSWERS = {"multi": ["a", "b"], "short": "中文", "number": 3, "rating": 5}


@pytest.mark.parametrize("field,value", [("multi", ["a", "a"]), ("multi", []),
    ("multi", ["x"]), ("short", "超过五个汉字"), ("short", 7), ("number", True),
    ("number", 1.5), ("number", 11), ("rating", 2.5), ("rating", 0)])
def test_all_types_validated(collaboration, field, value):
    client, _, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids, questions=ALL_QUESTIONS))
    url, body = submission(client, row, answers={**VALID_ANSWERS, field: value})
    assert client.post(url + "/submissions", json=body).status_code == 422
    assert client.post(url + "/submissions", json={**body, "answers": VALID_ANSWERS}).status_code == 200


def test_same_key_other_phone_conflicts_and_receipt_scoped(collaboration):
    client, _, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids, phone_limit=2))
    url, body = submission(client, row)
    first = client.post(url + "/submissions", json=body)
    assert first.status_code == 200
    _, other = submission(client, row, phone="13900139000")
    assert client.post(url + "/submissions", json=other).status_code == 409
    another = publish(client, ids, create(client, ids))
    assert client.post(f'/public/surveys/{another["public_token"]}/submission-receipts',
        json={"receipt_token": first.json()["data"]["receipt_token"]}).status_code == 401
    second = client.post(url + "/submissions", json={**body, "submission_key": "second"})
    assert second.json()["data"]["remaining"] == 0


def test_non_finite_number_returns_validation_error(collaboration):
    import json
    client, _, ids, *_ = collaboration
    row = publish(client, ids, create(client, ids, questions=ALL_QUESTIONS))
    url, body = submission(client, row, answers={**VALID_ANSWERS, "number": float("nan")})
    result = client.post(url + "/submissions", content=json.dumps(body),
                         headers={"Content-Type": "application/json"})
    assert result.status_code == 422
