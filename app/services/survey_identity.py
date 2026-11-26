"""Purpose-scoped credentials and fail-closed, atomic SMS challenges."""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time

from app.infrastructure import cache
from app.integrations import survey_sms as sms
from app.models.surveys import SurveyParticipant
from app.services.surveys import fail, published, require_open

CHALLENGE_TTL = 300

# Reserve all sending budgets atomically. A failed provider call still counts
# toward the budget, preventing expensive retry storms.
RESERVE_SCRIPT = """
for i=1,#KEYS do
  if tonumber(redis.call('GET',KEYS[i]) or '0') >= tonumber(ARGV[i*2-1]) then return 0 end
end
for i=1,#KEYS do
  local n=redis.call('INCR',KEYS[i])
  if n==1 then redis.call('EXPIRE',KEYS[i],ARGV[i*2]) end
end
return 1
"""
VERIFY_SCRIPT = """
if redis.call('EXISTS',KEYS[1]) == 0 then return -1 end
if redis.call('HGET',KEYS[1],'survey_id') ~= ARGV[1] then return -1 end
local tries=redis.call('HINCRBY',KEYS[1],'tries',1)
if tries > 5 then redis.call('DEL',KEYS[1]); return -2 end
if redis.call('HGET',KEYS[1],'code_digest') ~= ARGV[2] then
  if tries >= 5 then redis.call('DEL',KEYS[1]) end
  return 0
end
local data=redis.call('HGET',KEYS[1],'identity')
redis.call('DEL',KEYS[1])
return data
"""


def secret_key():
    key = os.environ.get("SURVEY_SECRET_KEY") or os.environ.get("SECRET_KEY", "")
    if len(key) < 32 or key.startswith(("dev-only", "change-me", "your-")):
        fail(503, "问卷签名密钥尚未配置，请联系管理员")
    return key.encode()


def digest(purpose, value):
    return hmac.new(secret_key(), (purpose + ":" + value).encode(), hashlib.sha256).hexdigest()


def sign_token(purpose, survey_id, data, ttl):
    payload = {"purpose": purpose, "survey_id": survey_id, "exp": int(time.time()) + ttl, **data}
    encoded = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")
    return encoded + "." + digest("token", encoded)


def read_token(token, purpose, survey_id):
    if not isinstance(token, str) or len(token) > 4096:
        fail(401, "身份凭据无效或已过期，请重新验证手机号")
    try:
        encoded, signature = token.split(".")
        if not hmac.compare_digest(signature, digest("token", encoded)):
            raise ValueError
        data = json.loads(base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4)))
        if data["purpose"] != purpose or data["survey_id"] != survey_id or data["exp"] <= time.time():
            raise ValueError
        return data
    except (ValueError, KeyError, TypeError, UnicodeError):
        fail(401, "身份凭据无效或已过期，请重新验证手机号")


def normalize_phone(phone):
    normalized = re.sub(r"[\s-]", "", phone)
    if normalized.startswith("+86"):
        normalized = normalized[3:]
    if not re.fullmatch(r"1[3-9]\d{9}", normalized):
        fail(422, "请输入有效的中国大陆手机号")
    return normalized


def phone_data(survey_id, phone, verified):
    phone = normalize_phone(phone)
    return {"digest": digest(f"phone:{survey_id}", phone),
            "masked_phone": phone[:3] + "****" + phone[-4:], "verified": verified}


def remaining(db, row, data):
    participant = db.query(SurveyParticipant).filter_by(
        survey_id=row.id, phone_digest=data["digest"]).first()
    return max(0, published(db, row).config["phone_limit"] - (participant.submission_count if participant else 0))


def identity_result(db, row, data):
    return {"identity_token": sign_token("identity", row.id, data, ttl=3600),
            "masked_phone": data["masked_phone"], "remaining": remaining(db, row, data)}


def identify(db, row, phone):
    require_open(db, row)
    if published(db, row).config["phone_mode"] != "self":
        fail(409, "该问卷需要短信验证手机号")
    return identity_result(db, row, phone_data(row.id, phone, False))


def redis_client():
    client = cache.get_redis_client()
    if client is None:
        fail(503, "验证码服务暂不可用，请稍后重试")
    return client


def prefix():
    return os.environ.get("SURVEY_REDIS_PREFIX", "survey")


def redis_call(fn):
    try:
        return fn()
    except Exception:
        fail(503, "验证码服务暂不可用，请稍后重试")


def challenge(db, row, phone, ip):
    require_open(db, row)
    if published(db, row).config["phone_mode"] != "sms":
        fail(409, "该问卷使用自填手机号，无需短信验证")
    if not sms.sms_configured():
        fail(503, "短信服务尚未配置，请联系管理员")
    phone = normalize_phone(phone)
    data = phone_data(row.id, phone, True)
    if remaining(db, row, data) == 0:
        fail(409, "该手机号已达到本问卷累计提交次数上限")
    client = redis_client()
    number = digest("sms-phone", phone)
    source = digest("sms-ip", ip)
    keys = [f"{prefix()}:sms:cooldown:{number}", f"{prefix()}:sms:phone:{number}",
            f"{prefix()}:sms:ip:{source}", f"{prefix()}:sms:survey:{row.id}", f"{prefix()}:sms:global"]
    limits = [1, 60, int(os.environ.get("SURVEY_SMS_PHONE_HOURLY_LIMIT", "5")), 3600,
              int(os.environ.get("SURVEY_SMS_IP_HOURLY_LIMIT", "30")), 3600,
              int(os.environ.get("SURVEY_SMS_SURVEY_HOURLY_LIMIT", "500")), 3600,
              int(os.environ.get("SURVEY_SMS_GLOBAL_HOURLY_LIMIT", "1000")), 3600]
    if not redis_call(lambda: client.eval(RESERVE_SCRIPT, len(keys), *keys, *limits)):
        fail(429, "验证码发送过于频繁，请稍后重试")
    challenge_id = secrets.token_urlsafe(24)
    code = f"{secrets.randbelow(1000000):06d}"
    key = f"{prefix()}:challenge:{challenge_id}"
    def save_challenge():
        with client.pipeline(transaction=True) as pipe:
            pipe.hset(key, mapping={"survey_id": row.id, "tries": 0,
                       "code_digest": digest(f"challenge:{challenge_id}", code),
                       "identity": json.dumps(data)})
            pipe.expire(key, CHALLENGE_TTL)
            pipe.execute()
    redis_call(save_challenge)
    try:
        sms.send_sms(phone, code)
    except Exception:
        redis_call(lambda: client.delete(key))
        raise
    return {"challenge_id": challenge_id, "expires_in": CHALLENGE_TTL, "retry_after": 60}


def verify(db, row, challenge_id, code):
    require_open(db, row)
    if published(db, row).config["phone_mode"] != "sms":
        fail(409, "该问卷无需短信验证")
    result = redis_call(lambda: redis_client().eval(
        VERIFY_SCRIPT, 1, f"{prefix()}:challenge:{challenge_id}", row.id,
        digest(f"challenge:{challenge_id}", code)))
    if result in (-1, -2, 0):
        fail(422, "验证码错误、过期或已使用，请重新获取")
    return identity_result(db, row, json.loads(result))
