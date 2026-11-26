"""Isolated SMS contract tests: all outbound HTTP is mocked."""

import base64
import hashlib
import hmac
import importlib
import json
import re
from urllib.parse import parse_qs, quote, urlencode
from unittest.mock import Mock

import pytest
import requests
from fastapi import HTTPException


SMS_ENV = {
    "SURVEY_SMS_ACCESS_KEY_ID": "sms-only-test-id",
    "SURVEY_SMS_ACCESS_KEY_SECRET": "sms-only-test-secret",
    "SURVEY_SMS_SIGN_NAME": "问卷 签名+*~",
    "SURVEY_SMS_TEMPLATE_CODE": "SMS_123456789",
}
PHONE = "13900001234"
CODE = "572903"


@pytest.fixture(autouse=True)
def isolate_environment_and_network(monkeypatch):
    for name in (*SMS_ENV, "SURVEY_SMS_REGION", "SURVEY_SMS_TIMEOUT_SECONDS"):
        monkeypatch.delenv(name, raising=False)

    def deny_network(*args, **kwargs):
        pytest.fail("Real network calls are forbidden in SMS tests")

    monkeypatch.setattr(requests.sessions.Session, "send", deny_network)


@pytest.fixture
def sms():
    return importlib.import_module("app.integrations.survey_sms")


@pytest.fixture
def configured(monkeypatch):
    for name, value in SMS_ENV.items():
        monkeypatch.setenv(name, value)


def assert_safe_error(error, status, capsys, caplog):
    assert isinstance(error, HTTPException)
    assert error.status_code == status
    assert re.search(r"[\u4e00-\u9fff]", error.detail)
    captured = capsys.readouterr()
    visible = str(error) + error.detail + captured.out + captured.err + caplog.text
    for sensitive in (*SMS_ENV.values(), PHONE, CODE, "upstream-private"):
        assert sensitive not in visible
    assert error.__cause__ is None
    assert error.__suppress_context__


@pytest.mark.parametrize("missing", [None, *SMS_ENV])
def test_missing_independent_config_fails_503_before_http(
    sms, monkeypatch, missing, capsys, caplog
):
    for name, value in SMS_ENV.items():
        if missing is not None and name != missing:
            monkeypatch.setenv(name, value)
    for name in (
        "ALIYUN_OSS_ACCESS_KEY_ID", "ALIYUN_OSS_ACCESS_KEY_SECRET",
        "ALIBABA_CLOUD_ACCESS_KEY_ID", "ALIBABA_CLOUD_ACCESS_KEY_SECRET",
        "ALIYUN_ACCESS_KEY_ID", "ALIYUN_ACCESS_KEY_SECRET",
        "LLM_API_KEY", "SILICONFLOW_API_KEY",
    ):
        monkeypatch.setenv(name, "unrelated-private-credential")
    post = Mock()
    monkeypatch.setattr(requests, "post", post)
    assert sms.sms_configured() is False
    with pytest.raises(HTTPException) as exc:
        sms.send_sms(PHONE, CODE)
    assert_safe_error(exc.value, 503, capsys, caplog)
    post.assert_not_called()


@pytest.mark.parametrize("name", SMS_ENV)
@pytest.mark.parametrize("value", [
    "", " \t\n", "change-me", " CHANGE_ME ", "changeme",
    "change-me-sms-key", "your-access-key", "<replace-me>", "placeholder",
])
def test_blank_and_placeholder_fields_are_not_configured(
    sms, configured, monkeypatch, name, value
):
    monkeypatch.setenv(name, value)
    assert sms.sms_configured() is False
    with pytest.raises(HTTPException) as exc:
        sms.send_sms(PHONE, CODE)
    assert exc.value.status_code == 503


@pytest.mark.parametrize("name,value", [
    ("SURVEY_SMS_REGION", ""),
    ("SURVEY_SMS_REGION", "change-me"),
    ("SURVEY_SMS_REGION", "https://untrusted.example"),
    ("SURVEY_SMS_TIMEOUT_SECONDS", ""),
    ("SURVEY_SMS_TIMEOUT_SECONDS", "change-me"),
    ("SURVEY_SMS_TIMEOUT_SECONDS", "not-a-number"),
    ("SURVEY_SMS_TIMEOUT_SECONDS", "0"),
    ("SURVEY_SMS_TIMEOUT_SECONDS", "-1"),
    ("SURVEY_SMS_TIMEOUT_SECONDS", "nan"),
    ("SURVEY_SMS_TIMEOUT_SECONDS", "inf"),
])
def test_unusable_optional_config_fails_before_http(
    sms, configured, monkeypatch, name, value
):
    monkeypatch.setenv(name, value)
    assert sms.sms_configured() is False
    with pytest.raises(HTTPException) as exc:
        sms.send_sms(PHONE, CODE)
    assert exc.value.status_code == 503


def test_configuration_is_usable_and_read_at_call_time(sms, configured, monkeypatch):
    assert sms.sms_configured() is True
    monkeypatch.delenv("SURVEY_SMS_ACCESS_KEY_SECRET")
    assert sms.sms_configured() is False


def response_for(payload, status=200):
    response = requests.Response()
    response.status_code = status
    response._content = json.dumps(payload).encode("utf-8")
    response._content_consumed = True
    return response


def capture_post(monkeypatch, response=None, error=None):
    post = Mock(return_value=response, side_effect=error)
    monkeypatch.setattr(requests, "post", post)
    return post


def signed_parameters(post):
    url = post.call_args.args[0]
    kwargs = post.call_args.kwargs
    assert url == "https://dysmsapi.aliyuncs.com/"
    assert kwargs["allow_redirects"] is False
    assert kwargs["verify"] is True
    assert isinstance(kwargs["params"], str)
    return {
        name: values[0]
        for name, values in parse_qs(kwargs["params"], strict_parsing=True).items()
    }


@pytest.mark.parametrize("region,timeout", [
    (None, None), ("ap-southeast-1", "2.5"),
])
def test_send_sms_uses_official_signed_rpc_and_minimal_success(
    sms, configured, monkeypatch, region, timeout, capsys, caplog
):
    if region is not None:
        monkeypatch.setenv("SURVEY_SMS_REGION", region)
        monkeypatch.setenv("SURVEY_SMS_TIMEOUT_SECONDS", timeout)
    response = response_for({
        "Code": "OK", "Message": CODE, "BizId": PHONE,
        "RequestId": SMS_ENV["SURVEY_SMS_ACCESS_KEY_SECRET"],
        "Unexpected": "upstream-private",
    })
    post = capture_post(monkeypatch, response)
    assert sms.send_sms(PHONE, CODE) is None
    post.assert_called_once()
    params = signed_parameters(post)
    assert post.call_args.kwargs["timeout"] == (float(timeout) if timeout else 10)
    assert set(params) == {
        "Action", "Version", "Format", "AccessKeyId", "SignatureMethod",
        "SignatureVersion", "SignatureNonce", "Timestamp", "RegionId",
        "PhoneNumbers", "SignName", "TemplateCode", "TemplateParam", "Signature",
    }
    assert params["Action"] == "SendSms"
    assert params["Version"] == "2017-05-25"
    assert params["Format"] == "JSON"
    assert params["SignatureMethod"] == "HMAC-SHA1"
    assert params["SignatureVersion"] == "1.0"
    assert params["AccessKeyId"] == SMS_ENV["SURVEY_SMS_ACCESS_KEY_ID"]
    assert params["SignName"] == SMS_ENV["SURVEY_SMS_SIGN_NAME"]
    assert params["TemplateCode"] == SMS_ENV["SURVEY_SMS_TEMPLATE_CODE"]
    assert params["RegionId"] == (region or "cn-hangzhou")
    assert params["PhoneNumbers"] == PHONE
    assert json.loads(params["TemplateParam"]) == {"code": CODE}
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", params["Timestamp"])
    assert params["SignatureNonce"]

    signature = params.pop("Signature")
    canonical = urlencode(sorted(params.items()), quote_via=quote, safe="~")
    to_sign = "POST&%2F&" + quote(canonical, safe="~")
    expected = base64.b64encode(hmac.new(
        (SMS_ENV["SURVEY_SMS_ACCESS_KEY_SECRET"] + "&").encode(),
        to_sign.encode(), hashlib.sha1,
    ).digest()).decode()
    assert signature == expected
    wire = post.call_args.kwargs["params"]
    assert "%20" in wire and "%2A" in wire and "%2B" in wire and "~" in wire
    assert SMS_ENV["SURVEY_SMS_ACCESS_KEY_SECRET"] not in wire
    assert not capsys.readouterr().out and not caplog.text


def test_signature_matches_official_published_reference_vector(sms):
    # https://help.aliyun.com/zh/sdk/product-overview/rpc-mechanism
    params = {
        "AccessKeyId": "testid", "Action": "DescribeDedicatedHosts",
        "Format": "JSON", "RegionId": "cn-beijing",
        "SignatureMethod": "HMAC-SHA1",
        "SignatureNonce": "edb2b34af0af9a6d14deaf7c1a5315eb",
        "SignatureVersion": "1.0", "Timestamp": "2023-03-13T08:34:30Z",
        "Version": "2014-05-26",
    }
    assert sms._signature(params, "testsecret", "GET") == "9NaGiOspFP5UPcwX8Iwt2YJXXuk="


def test_each_send_uses_a_fresh_nonce(sms, configured, monkeypatch):
    post = capture_post(monkeypatch, response_for({"Code": "OK"}))
    sms.send_sms(PHONE, CODE)
    first = signed_parameters(post)
    sms.send_sms(PHONE, CODE)
    second = signed_parameters(post)
    assert first["SignatureNonce"] != second["SignatureNonce"]
    assert first["Signature"] != second["Signature"]
    assert post.call_count == 2


@pytest.mark.parametrize("payload", [
    {"Code": "isv.BUSINESS_LIMIT_CONTROL", "Message": "upstream-private " + CODE},
    {"Code": "InvalidAccessKeyId.NotFound", "Message": SMS_ENV["SURVEY_SMS_ACCESS_KEY_ID"]},
    {"Code": "SignatureDoesNotMatch", "Message": SMS_ENV["SURVEY_SMS_ACCESS_KEY_SECRET"]},
    {"Code": "ok"}, {"Message": "OK"}, {}, None, [], "OK", 123,
])
def test_provider_rejects_or_malformed_json_are_safe_502(
    sms, configured, monkeypatch, payload, capsys, caplog
):
    post = capture_post(monkeypatch, response_for(payload))
    with pytest.raises(HTTPException) as exc:
        sms.send_sms(PHONE, CODE)
    assert_safe_error(exc.value, 502, capsys, caplog)
    post.assert_called_once()


@pytest.mark.parametrize("status", [301, 302, 400, 403, 429, 500, 503])
def test_http_failure_never_counts_as_success(
    sms, configured, monkeypatch, status, capsys, caplog
):
    post = capture_post(monkeypatch, response_for({"Code": "OK"}, status))
    with pytest.raises(HTTPException) as exc:
        sms.send_sms(PHONE, CODE)
    assert_safe_error(exc.value, 502, capsys, caplog)
    post.assert_called_once()


def test_non_json_is_safe_502(sms, configured, monkeypatch, capsys, caplog):
    response = response_for({})
    response._content = ("<html>upstream-private " + CODE).encode()
    post = capture_post(monkeypatch, response)
    with pytest.raises(HTTPException) as exc:
        sms.send_sms(PHONE, CODE)
    assert_safe_error(exc.value, 502, capsys, caplog)
    post.assert_called_once()


@pytest.mark.parametrize("error_type,status", [
    (requests.Timeout, 504),
    (requests.ConnectTimeout, 504),
    (requests.ReadTimeout, 504),
    (requests.exceptions.SSLError, 502),
    (requests.ConnectionError, 502),
    (requests.RequestException, 502),
])
def test_transport_failures_are_safe_and_never_retried(
    sms, configured, monkeypatch, error_type, status, capsys, caplog
):
    post = capture_post(monkeypatch, error=error_type(
        "upstream-private " + PHONE + CODE + " ".join(SMS_ENV.values())
    ))
    with pytest.raises(HTTPException) as exc:
        sms.send_sms(PHONE, CODE)
    assert_safe_error(exc.value, status, capsys, caplog)
    post.assert_called_once()
