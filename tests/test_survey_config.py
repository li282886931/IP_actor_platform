"""Survey deployment configuration; never contacts SMS or a live database."""
import json
import os
from pathlib import Path
import shutil
import subprocess

import pytest
from fastapi import HTTPException

from app.services.survey_identity import secret_key


ROOT = Path(__file__).resolve().parents[1]
SURVEY_DEFAULTS = {
    "SURVEY_SECRET_KEY": "",
    "SURVEY_PUBLIC_BASE_URL": "",
    "SURVEY_SMS_SIGN_NAME": "",
    "SURVEY_SMS_TEMPLATE_CODE": "",
    "SURVEY_SMS_ACCESS_KEY_ID": "",
    "SURVEY_SMS_ACCESS_KEY_SECRET": "",
    "SURVEY_SMS_REGION": "cn-hangzhou",
    "SURVEY_SMS_TIMEOUT_SECONDS": "10",
    "SURVEY_SMS_PHONE_HOURLY_LIMIT": "5",
    "SURVEY_SMS_IP_HOURLY_LIMIT": "30",
    "SURVEY_SMS_SURVEY_HOURLY_LIMIT": "500",
    "SURVEY_SMS_GLOBAL_HOURLY_LIMIT": "1000",
    "SURVEY_REDIS_PREFIX": "survey",
}


@pytest.mark.parametrize("key,default", SURVEY_DEFAULTS.items())
def test_survey_environment_template_and_compose_defaults(key, default):
    template = (ROOT / "deployment.env.example").read_text()
    compose = (ROOT / "docker-compose.yml").read_text()
    assert f"{key}={default}" in template.splitlines()
    assert f"      {key}: ${{{key}:-{default}}}" in compose.splitlines()


@pytest.mark.parametrize("survey_key", [None, ""])
def test_missing_or_blank_survey_key_uses_secure_application_key(monkeypatch, survey_key):
    monkeypatch.setenv("SECRET_KEY", "application-test-key-" * 3)
    if survey_key is None:
        monkeypatch.delenv("SURVEY_SECRET_KEY", raising=False)
    else:
        monkeypatch.setenv("SURVEY_SECRET_KEY", survey_key)
    assert secret_key() == ("application-test-key-" * 3).encode()


def test_explicit_survey_key_is_independent(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "application-test-key-" * 3)
    monkeypatch.setenv("SURVEY_SECRET_KEY", "independent-survey-key-" * 3)
    assert secret_key() == ("independent-survey-key-" * 3).encode()


@pytest.mark.parametrize("application_key", ["", "short", "dev-only-insecure-secret-key"])
def test_blank_survey_key_does_not_enable_insecure_fallback(monkeypatch, application_key):
    monkeypatch.setenv("SURVEY_SECRET_KEY", "")
    monkeypatch.setenv("SECRET_KEY", application_key)
    with pytest.raises(HTTPException) as error:
        secret_key()
    assert error.value.status_code == 503


@pytest.mark.skipif(shutil.which("docker") is None, reason="Docker CLI is needed to render Compose")
@pytest.mark.parametrize("overrides", [False, True], ids=["defaults", "overrides"])
def test_rendered_survey_configuration_is_backend_only(tmp_path, overrides):
    expected = dict(SURVEY_DEFAULTS)
    if overrides:
        expected.update({
            "SURVEY_SECRET_KEY": "independent-survey-test-key-" * 3,
            "SURVEY_PUBLIC_BASE_URL": "https://surveys.example.test",
            "SURVEY_SMS_SIGN_NAME": "survey-test-sign",
            "SURVEY_SMS_TEMPLATE_CODE": "SMS_TEST_ONLY",
            "SURVEY_SMS_ACCESS_KEY_ID": "survey-test-access-id",
            "SURVEY_SMS_ACCESS_KEY_SECRET": "survey-test-access-secret",
            "SURVEY_SMS_REGION": "cn-shanghai",
            "SURVEY_SMS_TIMEOUT_SECONDS": "12",
            "SURVEY_SMS_PHONE_HOURLY_LIMIT": "6",
            "SURVEY_SMS_IP_HOURLY_LIMIT": "31",
            "SURVEY_SMS_SURVEY_HOURLY_LIMIT": "501",
            "SURVEY_SMS_GLOBAL_HOURLY_LIMIT": "1001",
            "SURVEY_REDIS_PREFIX": "survey-test",
        })
    values = {
        "MYSQL_ROOT_PASSWORD": "test-root-password",
        "MYSQL_PASSWORD": "test-db-password",
        "REDIS_PASSWORD": "test-cache-password",
        "SECRET_KEY": "application-test-key-" * 3,
        "INITIAL_ROOT_PASSWORD": "test-account-password",
        "CONNECTOR_ENV_FILE": str(tmp_path / "absent-connectors.env"),
        "ALIYUN_OSS_ACCESS_KEY_ID": "unrelated-oss-test-id",
        "ALIYUN_OSS_ACCESS_KEY_SECRET": "unrelated-oss-test-secret",
        **(expected if overrides else {}),
    }
    env_file = tmp_path / "deployment.env"
    env_file.write_text("\n".join(f"{key}={value}" for key, value in values.items()))
    result = subprocess.run(
        ["docker", "compose", "--env-file", str(env_file), "-f",
         str(ROOT / "docker-compose.yml"), "config", "--format", "json"],
        capture_output=True, text=True, env={"PATH": os.environ["PATH"]},
    )
    assert result.returncode == 0, result.stderr
    services = json.loads(result.stdout)["services"]
    backend = services["backend"]
    for key, value in expected.items():
        assert backend["environment"].get(key) == value, key
        assert key not in backend.get("build", {}).get("args", {})
        for name in ("web", "mysql", "redis"):
            assert key not in services[name].get("environment", {})
            assert key not in services[name].get("build", {}).get("args", {})
