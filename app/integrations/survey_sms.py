"""Independent Aliyun SendSms adapter; challenge state belongs to the caller."""

import base64
import hashlib
import hmac
import json
import math
import os
import re
import uuid
from datetime import datetime, timezone
from urllib.parse import quote, urlencode

import requests
from fastapi import HTTPException


_ENDPOINT = "https://dysmsapi.aliyuncs.com/"
_REQUIRED_FIELDS = (
    "ACCESS_KEY_ID", "ACCESS_KEY_SECRET", "SIGN_NAME", "TEMPLATE_CODE",
)


def _usable(value: str) -> bool:
    normalized = re.sub(r"[-_\s]", "", value.lower())
    return bool(value) and not (
        normalized.startswith(("changeme", "your", "replaceme"))
        or normalized in {"placeholder", "todo", "example"}
        or value.startswith("<")
    )


def _configuration():
    values = {
        field: os.environ.get(f"SURVEY_SMS_{field}", "").strip()
        for field in _REQUIRED_FIELDS
    }
    if not all(_usable(value) for value in values.values()):
        return None
    region = os.environ.get("SURVEY_SMS_REGION", "cn-hangzhou").strip()
    if not _usable(region) or not re.fullmatch(r"[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*", region):
        return None
    try:
        timeout = float(os.environ.get("SURVEY_SMS_TIMEOUT_SECONDS", "10").strip())
    except ValueError:
        return None
    if not math.isfinite(timeout) or timeout <= 0:
        return None
    return {**values, "REGION": region, "TIMEOUT": timeout}


def sms_configured() -> bool:
    """Check usable local SMS configuration, without contacting the provider."""
    return _configuration() is not None


def _signature(params: dict, secret: str, method: str) -> str:
    # Official V2 RPC contract and reference vector:
    # https://help.aliyun.com/zh/sdk/product-overview/rpc-mechanism
    canonical = urlencode(
        sorted((key, value) for key, value in params.items() if key != "Signature"),
        quote_via=quote, safe="~",
    )
    to_sign = method + "&%2F&" + quote(canonical, safe="~")
    digest = hmac.new(
        (secret + "&").encode("utf-8"), to_sign.encode("utf-8"), hashlib.sha1,
    ).digest()
    return base64.b64encode(digest).decode("ascii")


def send_sms(phone: str, code: str) -> None:
    """Return only provider acceptance; never retry a non-idempotent SMS send."""
    config = _configuration()
    if config is None:
        raise HTTPException(503, "短信服务未配置完整，请联系管理员") from None

    # SendSms parameters: https://help.aliyun.com/en/sms/developer-reference/
    # api-dysmsapi-2017-05-25-sendsms
    params = {
        "Action": "SendSms",
        "Version": "2017-05-25",
        "Format": "JSON",
        "AccessKeyId": config["ACCESS_KEY_ID"],
        "SignatureMethod": "HMAC-SHA1",
        "SignatureVersion": "1.0",
        "SignatureNonce": uuid.uuid4().hex,
        "Timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "RegionId": config["REGION"],
        "PhoneNumbers": phone,
        "SignName": config["SIGN_NAME"],
        "TemplateCode": config["TEMPLATE_CODE"],
        "TemplateParam": json.dumps({"code": code}, ensure_ascii=False, separators=(",", ":")),
    }
    params["Signature"] = _signature(params, config["ACCESS_KEY_SECRET"], "POST")
    try:
        response = requests.post(
            _ENDPOINT,
            params=urlencode(sorted(params.items()), quote_via=quote, safe="~"),
            timeout=config["TIMEOUT"],
            allow_redirects=False,
            verify=True,
        )
    except requests.Timeout:
        raise HTTPException(504, "短信服务响应超时，请稍后重试") from None
    except requests.RequestException:
        raise HTTPException(502, "短信服务暂不可用，请稍后重试") from None

    try:
        if not 200 <= response.status_code < 300:
            raise HTTPException(502, "短信发送失败，请稍后重试") from None
        try:
            payload = response.json()
        except ValueError:
            raise HTTPException(502, "短信服务返回异常，请稍后重试") from None
        if not isinstance(payload, dict) or payload.get("Code") != "OK":
            raise HTTPException(502, "短信发送失败，请稍后重试") from None
    finally:
        response.close()
