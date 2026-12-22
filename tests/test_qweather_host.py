from types import SimpleNamespace

import pytest

from app.integrations import connectors, connector_runtime


class Response:
    def raise_for_status(self):
        pass

    def json(self):
        return {"code": "200", "daily": [{
            "fxDate": "2026-11-30", "tempMax": "8", "tempMin": "-1",
            "humidity": "30", "textDay": "晴",
        }]}


def test_forecast_uses_dedicated_host_and_header(monkeypatch):
    monkeypatch.setenv("QWEATHER_API_HOST", "https://testaccount.yun.qweatherapi.com/")
    calls = []
    result = connectors.fetch_qweather_daily_forecast(
        "test-weather-key", {"location": "101010100"},
        lambda url, **kw: calls.append((url, kw)) or Response(),
    )
    assert calls == [("https://testaccount.yun.qweatherapi.com/v7/weather/3d", {
        "params": {"location": "101010100"}, "headers": {"X-QW-Api-Key": "test-weather-key"},
        "timeout": 10, "allow_redirects": False,
    })]
    assert result["source_uri"] == calls[0][0]
    assert result["records"][0]["value_json"]["temp_max"] == 8
    assert "test-weather-key" not in str(result)


@pytest.mark.parametrize("host", ["", "devapi.qweather.com", "http://abc.yun.qweatherapi.com",
    "abc.yun.qweatherapi.com.attacker.org", "abc.yun.qweatherapi.com/path",
    "user@abc.yun.qweatherapi.com", "abc.yun.qweatherapi.com:443"])
def test_bad_host_never_sends_key(monkeypatch, host):
    monkeypatch.setenv("QWEATHER_API_HOST", host)
    with pytest.raises(ValueError, match="API Host"):
        connectors.fetch_qweather_daily_forecast(
            "test-weather-key", {"location": "101010100"},
            lambda *_a, **_kw: pytest.fail("must not send credentials"),
        )


def test_registration_uses_same_host_and_authentication(monkeypatch):
    monkeypatch.setenv("QWEATHER_API_HOST", "testaccount.yun.qweatherapi.com")
    calls = []
    monkeypatch.setattr(connector_runtime.live_reads, "request_json",
        lambda method, url, **kw: calls.append((method, url, kw)) or ({"code": "200"}, {}))
    result = connector_runtime._qweather_connection(SimpleNamespace(), SimpleNamespace(), "test-weather-key")
    assert result["ok"]
    assert calls == [("GET", "https://testaccount.yun.qweatherapi.com/v7/weather/3d", {
        "headers": {"X-QW-Api-Key": "test-weather-key"},
        "params": {"location": "101010100"}, "timeout": 10,
    })]


def test_registration_missing_host_returns_safe_error(monkeypatch):
    monkeypatch.delenv("QWEATHER_API_HOST", raising=False)
    monkeypatch.setattr(connector_runtime.live_reads, "request_json",
        lambda *_a, **_kw: pytest.fail("must not send"))
    result = connector_runtime._qweather_connection(SimpleNamespace(), SimpleNamespace(), "test-weather-key")
    assert not result["ok"]
    assert result["code"] == "host_missing"
    assert "test-weather-key" not in str(result)


def test_registration_provider_rejection(monkeypatch):
    monkeypatch.setenv("QWEATHER_API_HOST", "testaccount.yun.qweatherapi.com")
    monkeypatch.setattr(connector_runtime.live_reads, "request_json", lambda *_a, **_kw: ({"code": "401"}, {}))
    result = connector_runtime._qweather_connection(SimpleNamespace(), SimpleNamespace(), "test-weather-key")
    assert result["code"] == "provider_rejected"


def test_weather_backend_image_override_preserves_web_image(tmp_path):
    import json
    import shutil
    import subprocess
    from pathlib import Path
    from test_deployment import deployment_env
    if not shutil.which("docker"):
        pytest.skip("Docker Compose is needed")
    root = Path(__file__).resolve().parents[1]
    env = {**deployment_env(), "BACKEND_IMAGE": "ip-actor-backend:weather-test",
           "IMAGE_TAG": "existing-release"}
    env_file = tmp_path / "deployment.env"
    env_file.write_text("\n".join(f"{key}={value}" for key, value in env.items()))
    result = subprocess.run(["docker", "compose", "--env-file", str(env_file),
        "-f", str(root / "docker-compose.yml"), "config", "--format", "json"],
        capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    services = json.loads(result.stdout)["services"]
    assert services["backend"]["image"] == "ip-actor-backend:weather-test"
    assert services["web"]["image"] == "ip-actor-web:existing-release"
