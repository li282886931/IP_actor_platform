import csv
from dataclasses import dataclass
from datetime import datetime, timezone
from io import BytesIO, StringIO

from sqlalchemy import func

from app.models.surveys import SurveyAnswer, SurveyParticipant, SurveySubmission, SurveyVersion
from app.services import surveys


@dataclass(frozen=True)
class Filters:
    version: int | None = None
    status: str = "valid"
    start_at: datetime | None = None
    end_at: datetime | None = None


def utc_filter(value):
    if value is None:
        return None
    try:
        parsed = datetime.fromisoformat(value) if isinstance(value, str) else value
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).replace(tzinfo=None)
    except (ValueError, TypeError, OverflowError):
        surveys.fail(422, "筛选时间格式不正确")


def filters(db, row, version=None, status="valid", start_at=None, end_at=None):
    if status not in ("valid", "invalid", "all"):
        surveys.fail(422, "答卷状态筛选不正确")
    if version is not None and (version < 1 or surveys.published(db, row, version) is None):
        surveys.fail(422, "问卷版本不存在")
    start, end = utc_filter(start_at), utc_filter(end_at)
    if start and end and start > end:
        surveys.fail(422, "开始时间不能晚于结束时间")
    return Filters(version, status, start, end)


def submission_query(db, row, selection, include_status=True):
    query = db.query(SurveySubmission).filter_by(survey_id=row.id)
    if selection.version is not None:
        query = query.filter(SurveySubmission.version == selection.version)
    if include_status and selection.status != "all":
        query = query.filter(SurveySubmission.status == selection.status)
    if selection.start_at is not None:
        query = query.filter(SurveySubmission.submitted_at >= selection.start_at)
    if selection.end_at is not None:
        query = query.filter(SurveySubmission.submitted_at <= selection.end_at)
    return query


def answer_map(db, submissions):
    ids = [submission.id for submission in submissions]
    result = {submission_id: {} for submission_id in ids}
    if ids:
        for answer in db.query(SurveyAnswer).filter(SurveyAnswer.submission_id.in_(ids)):
            result[answer.submission_id][answer.question_id] = answer.value
    return result


def submission_detail(submission, participant, answers):
    return {
        "id": submission.id, "version": submission.version,
        "masked_phone": participant.masked_phone,
        "phone_verified": bool(submission.phone_verified), "status": submission.status,
        "submitted_at": submission.submitted_at.replace(tzinfo=timezone.utc),
        "answers": answers, "invalid_reason": submission.invalid_reason,
    }


def submission_list(db, row, selection):
    rows = submission_query(db, row, selection).join(
        SurveyParticipant, SurveySubmission.participant_id == SurveyParticipant.id,
    ).add_entity(SurveyParticipant).order_by(
        SurveySubmission.submitted_at.desc(), SurveySubmission.id.desc(),
    ).all()
    answers = answer_map(db, [submission for submission, _ in rows])
    return {
        "items": [submission_detail(submission, participant, answers[submission.id])
                  for submission, participant in rows],
        "total": len(rows),
    }


def stats(db, row, selection):
    # A single immutable snapshot is the denominator and label source for each report.
    version = selection.version if selection.version is not None else row.published_version
    snapshot = surveys.published(db, row, version) if version is not None else None
    if snapshot is None:
        return {"valid_count": 0, "invalid_count": 0, "participant_count": 0, "questions": []}
    selection = Filters(version, selection.status, selection.start_at, selection.end_at)
    counts = dict(submission_query(db, row, selection, include_status=False).with_entities(
        SurveySubmission.status, func.count(SurveySubmission.id),
    ).group_by(SurveySubmission.status).all())
    submissions = submission_query(db, row, selection).all()
    answers = answer_map(db, submissions)
    questions = []
    for question in snapshot.config["questions"]:
        values = [answers[s.id][question["id"]] for s in submissions
                  if question["id"] in answers[s.id]
                  and answers[s.id][question["id"]] not in (None, "", [])]
        answered = len(values)
        result = {
            "id": question["id"], "type": question["type"], "title": question["title"],
            "answered_count": answered, "skipped_count": len(submissions) - answered,
            "options": [], "average": None, "values": [],
        }
        if question["type"] in ("single", "multiple"):
            for option in question.get("options", []):
                count = sum(option["id"] in value if isinstance(value, list)
                            else option["id"] == value for value in values)
                result["options"].append({
                    "id": option["id"], "label": option["label"], "count": count,
                    "percentage": round(count * 100 / answered, 2) if answered else 0,
                })
        else:
            result["values"] = values
            if question["type"] in ("number", "rating") and values:
                result["average"] = sum(values) / answered
        questions.append(result)
    return {
        "valid_count": counts.get("valid", 0), "invalid_count": counts.get("invalid", 0),
        "participant_count": len({s.participant_id for s in submissions}), "questions": questions,
    }


def invalidate(db, ctx, row, submission_id, reason):
    reason = reason.strip()
    if not reason or len(reason) > 1000:
        surveys.fail(422, "请填写不超过1000字的作废原因")
    submission = db.query(SurveySubmission).filter_by(
        id=submission_id, survey_id=row.id,
    ).with_for_update().first()
    if submission is None:
        surveys.fail(404, "答卷不存在")
    if submission.status == "invalid":
        if submission.invalid_reason != reason:
            surveys.fail(409, "答卷已作废，不能修改作废原因")
    else:
        submission.status = "invalid"
        submission.invalid_reason = reason
        surveys.audit(db, ctx, row, "invalidate", {
            "submission_id": submission.id, "version": submission.version, "reason": reason,
        })
        db.flush()
    participant = db.get(SurveyParticipant, submission.participant_id)
    return submission_detail(submission, participant, answer_map(db, [submission])[submission.id])


def answer_text(question, value):
    if value is None:
        return ""
    labels = {option["id"]: option["label"] for option in question.get("options", [])}
    if question["type"] == "single":
        return labels.get(value, str(value))
    if question["type"] == "multiple":
        return "; ".join(labels.get(item, str(item)) for item in value)
    return value


def csv_safe(value):
    if isinstance(value, str) and (value.lstrip().startswith(("=", "+", "-", "@"))
                                   or value.startswith(("\t", "\r", "\n"))):
        return "'" + value
    return value


def export(db, ctx, row, selection, format="csv"):
    if format not in ("csv", "xlsx"):
        surveys.fail(422, "仅支持CSV或XLSX导出")
    query = db.query(SurveyVersion).filter_by(survey_id=row.id)
    if selection.version is not None:
        query = query.filter_by(version=selection.version)
    snapshots = query.order_by(SurveyVersion.version).all()
    data = submission_list(db, row, selection)
    columns = [(snapshot.version, question) for snapshot in snapshots
               for question in snapshot.config["questions"]]
    headers = ["id", "version", "masked_phone", "phone_verified", "status", "submitted_at",
               "invalid_reason"]
    headers += [f'v{version}: {question["title"]}' if len(snapshots) > 1 else question["title"]
                for version, question in columns]
    rows = [headers]
    for item in data["items"]:
        values = [item["id"], item["version"], item["masked_phone"], item["phone_verified"],
                  item["status"], item["submitted_at"].isoformat(), item["invalid_reason"]]
        values += [answer_text(question, item["answers"].get(question["id"]))
                   if item["version"] == version else "" for version, question in columns]
        rows.append(values)
    if format == "csv":
        buffer = StringIO(newline="")
        csv.writer(buffer).writerows([[csv_safe(value) for value in values] for values in rows])
        content = buffer.getvalue().encode("utf-8-sig")
        media_type = "text/csv"
    else:
        from openpyxl import Workbook
        from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Submissions"
        for row_index, values in enumerate(rows, 1):
            for column_index, value in enumerate(values, 1):
                cell = sheet.cell(row_index, column_index)
                if isinstance(value, str):
                    cell.value = ILLEGAL_CHARACTERS_RE.sub("", value)
                    cell.data_type = "s"
                else:
                    cell.value = value
        buffer = BytesIO()
        workbook.save(buffer)
        content = buffer.getvalue()
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    surveys.audit(db, ctx, row, "export", {
        "format": format, "version": selection.version, "status": selection.status,
        "start_at": selection.start_at.isoformat() if selection.start_at else None,
        "end_at": selection.end_at.isoformat() if selection.end_at else None,
        "count": data["total"],
    })
    return content, media_type
