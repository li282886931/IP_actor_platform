"""Run only against an explicitly supplied, disposable survey_test database."""
import os
import secrets
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Tenant, User
from app.models.surveys import Survey, SurveyVersion, SurveyParticipant, SurveySubmission, SurveyAnswer
from app.schemas.surveys import SurveyConfig, SubmitAnswers
from app.services import survey_identity as identity, survey_submissions as submissions


@pytest.fixture
def mysql(monkeypatch):
    dsn = os.environ.get("SURVEY_TEST_MYSQL_URL")
    if not dsn:
        pytest.skip("SURVEY_TEST_MYSQL_URL is required for isolated MySQL verification")
    url = make_url(dsn)
    if url.get_backend_name() != "mysql" or not (url.database or "").startswith("survey_test"):
        pytest.fail("Use a disposable survey_test MySQL database only")
    admin = create_engine(url)
    name = "survey_test_" + secrets.token_hex(8)
    with admin.begin() as db:
        db.execute(text(f"CREATE DATABASE `{name}` CHARACTER SET utf8mb4"))
    engine = create_engine(url.set(database=name), pool_size=12, max_overflow=0)
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, expire_on_commit=False)
    monkeypatch.setenv("SURVEY_SECRET_KEY", "survey-mysql-test-secret-" * 3)
    from test_surveys import config
    config_json = SurveyConfig.model_validate(config()).model_dump(mode="json")
    with sessions.begin() as db:
        tenant = Tenant(name="隔离测试空间")
        user = User(name="测试主办方", group_code="Organizer")
        db.add_all([tenant, user])
        db.flush()
        survey = Survey(tenant_id=tenant.id, owner_id=user.id, public_token=secrets.token_urlsafe(24),
                        status="published", draft_config=config_json, published_version=1)
        db.add(survey)
        db.flush()
        db.add(SurveyVersion(survey_id=survey.id, version=1, config=config_json))
        token, survey_id = survey.public_token, survey.id
    credential = identity.sign_token("identity", survey_id,
        identity.phone_data(survey_id, "13800138000", False), ttl=3600)
    body = SubmitAnswers(version=1, identity_token=credential,
                         submission_key="same-request", answers={"q1": "a"})
    try:
        yield sessions, token, body
    finally:
        engine.dispose()
        with admin.begin() as db:
            db.execute(text(f"DROP DATABASE `{name}`"))
        admin.dispose()


def race(sessions, token, bodies):
    barrier = Barrier(len(bodies))
    def work(body):
        barrier.wait(timeout=10)
        try:
            with sessions.begin() as db:
                return submissions.submit(db, token, body)
        except HTTPException as exc:
            return exc.status_code
    with ThreadPoolExecutor(max_workers=len(bodies)) as pool:
        return list(pool.map(work, bodies))


def test_last_slot_concurrency(mysql):
    sessions, token, body = mysql
    results = race(sessions, token, [body.model_copy(update={"submission_key": f"request-{i}"}) for i in range(8)])
    assert sum(isinstance(r, dict) for r in results) == 1
    assert results.count(409) == 7
    with sessions() as db:
        assert db.query(SurveyParticipant).one().submission_count == 1
        assert db.query(SurveySubmission).count() == db.query(SurveyAnswer).count() == 1


def test_same_request_concurrency(mysql):
    sessions, token, body = mysql
    results = race(sessions, token, [body] * 8)
    assert all(r == results[0] for r in results)
    assert isinstance(results[0], dict)
    with sessions() as db:
        assert db.query(SurveyParticipant).one().submission_count == 1
        assert db.query(SurveySubmission).count() == 1


def test_failed_answer_write_rolls_back_quota(mysql):
    sessions, token, body = mysql
    def fail_write(*_):
        raise RuntimeError("injected answer storage failure")
    event.listen(SurveyAnswer, "before_insert", fail_write)
    try:
        with pytest.raises(RuntimeError):
            with sessions.begin() as db:
                submissions.submit(db, token, body)
    finally:
        event.remove(SurveyAnswer, "before_insert", fail_write)
    with sessions() as db:
        assert db.query(SurveyParticipant).count() == 0
        assert db.query(SurveySubmission).count() == 0
    with sessions.begin() as db:
        assert submissions.submit(db, token, body)["remaining"] == 0
