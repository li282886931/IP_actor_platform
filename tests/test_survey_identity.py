import base64
import json

import pytest
from fastapi import HTTPException
from test_collaboration import collaboration
from test_surveys import create, publish


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setenv("SURVEY_SECRET_KEY", "survey-test-secret-" * 4)


def test_self_identification_no_account_and_scoped_token(collaboration):
    client, sessions, ids, *_ = collaboration
    from app.models import User
    with sessions() as db:
        before = db.query(User).count()
    row = publish(client, ids, create(client, ids))
    url = f'/public/surveys/{row["public_token"]}'
    assert client.post(url + "/identify", json={"phone": "13800138000", "consent": False}).status_code == 422
    assert client.post(url + "/identify", json={"phone": "123", "consent": True}).status_code == 422
    response = client.post(url + "/identify", json={"phone": "+86 138-0013-8000", "consent": True})
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["masked_phone"] == "138****8000" and data["remaining"] == 1
    payload = json.loads(base64.urlsafe_b64decode(data["identity_token"].split(".")[0] + "=="))
    assert "13800138000" not in str(payload)
    assert payload["verified"] is False
    with sessions() as db:
        assert db.query(User).count() == before
    from app.services.survey_identity import read_token
    assert read_token(data["identity_token"], "identity", row["id"])["digest"]
    with pytest.raises(HTTPException):
        read_token(data["identity_token"], "identity", row["id"] + 1)
    with pytest.raises(HTTPException):
        read_token(data["identity_token"], "receipt", row["id"])


def test_expired_and_tampered_tokens(monkeypatch):
    from app.services import survey_identity as identity
    token = identity.sign_token("identity", 1, {"digest": "x"}, ttl=10)
    with pytest.raises(HTTPException):
        identity.read_token(token + "x", "identity", 1)
    now = identity.time.time()
    monkeypatch.setattr(identity.time, "time", lambda: now + 11)
    with pytest.raises(HTTPException):
        identity.read_token(token, "identity", 1)


def test_secret_required(monkeypatch):
    from app.services import survey_identity as identity
    monkeypatch.delenv("SURVEY_SECRET_KEY", raising=False)
    monkeypatch.delenv("SECRET_KEY", raising=False)
    with pytest.raises(HTTPException) as error:
        identity.sign_token("identity", 1, {}, ttl=10)
    assert error.value.status_code == 503


def test_sms_requires_provider_and_redis(collaboration, monkeypatch):
    from app.services import surveys
    from app.services import survey_identity as identity
    client, _, ids, *_ = collaboration
    monkeypatch.setattr(surveys, "sms_configured", lambda: True)
    row = publish(client, ids, create(client, ids, phone_mode="sms"))
    url = f'/public/surveys/{row["public_token"]}'
    assert client.post(url + "/identify", json={"phone": "13800138000", "consent": True}).status_code == 409
    monkeypatch.setattr(identity.sms, "sms_configured", lambda: False)
    monkeypatch.setattr(identity.sms, "send_sms", lambda *_: pytest.fail("must not send"))
    assert client.post(url + "/phone-challenges", json={"phone": "13800138000", "consent": True}).status_code == 503
    monkeypatch.setattr(identity.sms, "sms_configured", lambda: True)
    monkeypatch.setattr(identity.cache, "get_redis_client", lambda: None)
    assert client.post(url + "/phone-challenges", json={"phone": "13800138000", "consent": True}).status_code == 503
