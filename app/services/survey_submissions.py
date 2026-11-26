"""Validate snapshots and serialize quota decisions within one DB transaction."""
import hashlib
import json
import math
from datetime import datetime, timezone

from app.models.surveys import SurveyAnswer, SurveyParticipant, SurveySubmission
from app.services import survey_identity as identity
from app.services import surveys


def validate_answers(config, answers):
    questions = {q["id"]: q for q in config["questions"]}
    if set(answers) - set(questions):
        surveys.fail(422, "答卷包含未知题目，请刷新问卷")
    result = {}
    for key, q in questions.items():
        value = answers.get(key)
        missing = value is None or value == "" or value == [] or (isinstance(value, str) and not value.strip())
        if missing:
            if q["required"]:
                surveys.fail(422, f'请填写必答题：{q["title"]}')
            continue
        kind = q["type"]
        option_ids = {o["id"] for o in q["options"]}
        valid = True
        if kind == "single":
            valid = isinstance(value, str) and value in option_ids
        elif kind == "multiple":
            valid = isinstance(value, list) and all(isinstance(v, str) and v in option_ids for v in value)
            if valid:
                valid = (len(set(value)) == len(value) and
                         (q["min_select"] or 0) <= len(value) <= (q["max_select"] or len(option_ids)))
        elif kind in ("short_text", "long_text"):
            valid = isinstance(value, str) and len(value) <= q["max_length"]
        elif kind in ("number", "rating"):
            valid = not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value)
            if valid:
                low = q["min_value"] if q["min_value"] is not None else (1 if kind == "rating" else None)
                high = q["max_value"] if q["max_value"] is not None else (5 if kind == "rating" else None)
                valid = ((low is None or value >= low) and (high is None or value <= high) and
                         (not (q["integer_only"] or kind == "rating") or int(value) == value))
        if not valid:
            surveys.fail(422, f'答案格式或范围不正确：{q["title"]}')
        result[key] = value
    return result


def submit(db, token, body):
    # Every new submission and management mutation takes the same survey lock.
    # MySQL locking reads see the latest committed quota even at REPEATABLE READ.
    row = surveys.public_survey(db, token, lock=True)
    data = identity.read_token(body.identity_token, "identity", row.id)
    try:
        raw_content = json.dumps({"version": body.version, "answers": body.answers, "phone": data["digest"]},
                                sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    except (ValueError, TypeError):
        surveys.fail(422, "答卷包含无效数字或格式，请检查后重试")
    content_digest = hashlib.sha256(raw_content.encode()).hexdigest()
    previous = db.query(SurveySubmission).filter_by(survey_id=row.id,
                    submission_key=body.submission_key).with_for_update().first()
    if previous:
        if previous.content_digest != content_digest:
            surveys.fail(409, "此提交标识已经用于另一份答卷，请重新提交")
        return previous.receipt
    surveys.require_open(db, row)
    if body.version != row.published_version:
        surveys.fail(409, "问卷题目已更新，请刷新并核对答案后提交")
    snapshot = surveys.published(db, row)
    if snapshot.config["phone_mode"] == "sms" and data.get("verified") is not True:
        surveys.fail(401, "请先完成短信验证")
    answers = validate_answers(snapshot.config, body.answers)
    participant = db.query(SurveyParticipant).filter_by(
        survey_id=row.id, phone_digest=data["digest"]).with_for_update().first()
    if participant is None:
        participant = SurveyParticipant(survey_id=row.id, phone_digest=data["digest"],
                                       masked_phone=data["masked_phone"], submission_count=0)
        db.add(participant)
        db.flush()
    limit = snapshot.config["phone_limit"]
    if participant.submission_count >= limit:
        surveys.fail(409, "该手机号已达到本问卷累计提交次数上限")
    now = datetime.now(timezone.utc)
    entry = SurveySubmission(survey_id=row.id, participant_id=participant.id, version=body.version,
        submission_key=body.submission_key, content_digest=content_digest,
        phone_verified=int(data["verified"]), receipt={}, submitted_at=now.replace(tzinfo=None))
    db.add(entry)
    db.flush()
    participant.submission_count += 1
    receipt_token = identity.sign_token("receipt", row.id, {"receipt_id": entry.id}, ttl=7 * 86400)
    entry.receipt = {"receipt_id": entry.id, "receipt_token": receipt_token,
        "remaining": limit - participant.submission_count, "submitted_at": now.isoformat(),
        "end_message": snapshot.config["end_message"]}
    for key, value in answers.items():
        db.add(SurveyAnswer(submission_id=entry.id, question_id=key, value=value))
    db.flush()
    return entry.receipt


def receipt(db, token, receipt_token):
    row = surveys.public_survey(db, token)
    data = identity.read_token(receipt_token, "receipt", row.id)
    entry = db.query(SurveySubmission).filter_by(id=data["receipt_id"], survey_id=row.id).first()
    if entry is None:
        surveys.fail(404, "提交回执不存在")
    return entry.receipt
