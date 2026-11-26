"""Live Redis Lua verification, using unique test keys and mocked SMS only."""
import os
import secrets
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import HTTPException
from test_collaboration import collaboration
from test_surveys import create, publish


@pytest.fixture
def redis_env(monkeypatch):
    url = os.environ.get("SURVEY_TEST_REDIS_URL")
    if not url:
        pytest.skip("SURVEY_TEST_REDIS_URL required for isolated Redis verification")
    import redis
    from app.services import survey_identity as identity, surveys
    client = redis.Redis.from_url(url, decode_responses=True)
    client.ping()
    prefix = "survey_test_" + secrets.token_hex(12)
    monkeypatch.setenv("SURVEY_REDIS_PREFIX", prefix)
    monkeypatch.setenv("SURVEY_SECRET_KEY", "survey-redis-test-secret-" * 3)
    monkeypatch.setattr(identity.cache, "get_redis_client", lambda: client)
    monkeypatch.setattr(identity.sms, "sms_configured", lambda: True)
    monkeypatch.setattr(surveys, "sms_configured", lambda: True)
    captured = []
    monkeypatch.setattr(identity.sms, "send_sms", lambda phone, code: captured.append((phone, code)))
    try:
        yield client, prefix, captured
    finally:
        keys = list(client.scan_iter(match=prefix + ":*"))
        if keys:
            client.delete(*keys)
        client.close()


def test_challenge_atomic_consume_and_send_cooldown(collaboration, redis_env):
    client, _, ids, *_ = collaboration
    redis, prefix, captured = redis_env
    row = publish(client, ids, create(client, ids, phone_mode="sms"))
    url = f'/public/surveys/{row["public_token"]}'
    body = {"phone": "13800138000", "consent": True}
    sent = client.post(url + "/phone-challenges", json=body)
    assert sent.status_code == 200, sent.text
    assert client.post(url + "/phone-challenges", json=body).status_code == 429
    assert len(captured) == 1
    challenge = sent.json()["data"]["challenge_id"]
    assert all("13800138000" not in value for value in redis.hgetall(prefix + ":challenge:" + challenge).values())
    verify = {"challenge_id": challenge, "code": captured[0][1]}
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda _: client.post(url + "/verify-phone", json=verify), range(6)))
    assert sum(r.status_code == 200 for r in results) == 1
    assert sum(r.status_code == 422 for r in results) == 5


def test_attempt_exhaustion_expiry_cross_survey_and_provider_failure(collaboration, redis_env, monkeypatch):
    client, _, ids, *_ = collaboration
    redis, prefix, captured = redis_env
    from app.services import survey_identity as identity
    row = publish(client, ids, create(client, ids, phone_mode="sms"))
    another = publish(client, ids, create(client, ids, phone_mode="sms"))
    url = f'/public/surveys/{row["public_token"]}'
    def send(phone):
        return client.post(url + "/phone-challenges", json={"phone": phone, "consent": True})
    challenge = send("13800138000").json()["data"]["challenge_id"]
    assert client.post(f'/public/surveys/{another["public_token"]}/verify-phone',
                       json={"challenge_id": challenge, "code": captured[0][1]}).status_code == 422
    wrong = "000000" if captured[0][1] != "000000" else "999999"
    for _ in range(5):
        assert client.post(url + "/verify-phone", json={"challenge_id": challenge, "code": wrong}).status_code == 422
    assert not redis.exists(prefix + ":challenge:" + challenge)
    challenge = send("13900139000").json()["data"]["challenge_id"]
    redis.delete(prefix + ":challenge:" + challenge)
    assert client.post(url + "/verify-phone", json={"challenge_id": challenge, "code": captured[-1][1]}).status_code == 422
    def provider_error(*_):
        raise HTTPException(502, "短信发送失败")
    monkeypatch.setattr(identity.sms, "send_sms", provider_error)
    assert send("13700137000").status_code == 502
    assert list(redis.scan_iter(match=prefix + ":challenge:*")) == []
