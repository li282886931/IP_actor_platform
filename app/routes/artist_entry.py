from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import AwareDatetime, Field, HttpUrl, StringConstraints, model_validator
from typing_extensions import Annotated
from sqlalchemy.orm import Session

from app.core.responses import json_ok
from app.database import get_db
from app.models import OperatingRecord, PersonalRecord, Project, ProjectGrant
from app.routes.collaboration import context
from app.schemas.collaboration import RequestIn, StrictModel
from app.services.collaboration import fail, mutate, project_access

router = APIRouter(prefix="/artist-entry", tags=["艺人入驻"])
CARD, OPENING, APPLICATION = "artist_card", "artist_opening", "artist_application"
Format = Literal["独唱", "乐队 / 组合", "器乐", "其他"]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]


class Card(StrictModel):
    name: Name
    city: Name
    format: Format
    work_url: HttpUrl | None = None


class SaveCard(RequestIn):
    card: Card
    revision: int | None = Field(default=None, ge=1)


class Opening(RequestIn):
    project_id: int = Field(gt=0)
    title: Name
    city: Name
    venue: str = Field(default="", max_length=180)
    host: Name
    source_url: HttpUrl
    starts_at: AwareDatetime
    deadline_at: AwareDatetime
    feedback_at: AwareDatetime | None = None
    formats: list[Format] = Field(min_length=1, max_length=4)
    duration_min: int | None = Field(default=None, gt=0, le=1440)
    compensation: str = Field(default="", max_length=500)
    logistics: str = Field(default="", max_length=500)
    requirements: str = Field(default="", max_length=1000)
    bonus: str = Field(default="", max_length=1000)
    newcomers: bool = False
    work_required: bool = False

    @model_validator(mode="after")
    def ordered(self):
        if self.deadline_at <= datetime.now(timezone.utc) or self.deadline_at >= self.starts_at:
            raise ValueError("投递截止须晚于现在且早于演出时间")
        if self.feedback_at and not self.deadline_at <= self.feedback_at < self.starts_at:
            raise ValueError("反馈时间须在截止与演出之间")
        return self


class Apply(RequestIn):
    card_revision: int = Field(ge=1)
    available: Name
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    share_work: bool = False
    consent: Literal[True]


class Review(RequestIn):
    action: Literal["viewed", "needs_more", "invited", "declined", "withdrawn"]
    revision: int = Field(ge=1)
    note: str = Field(default="", max_length=1000)
    supplement_until: AwareDatetime | None = None


class OpeningState(RequestIn):
    action: Literal["pause", "resume", "close"]
    revision: int = Field(ge=1)


def artist(ctx):
    if ctx.user.group_code != "Artist":
        fail(403, "仅艺人账号可操作本人名片和投递")


def get_card(db, ctx):
    return db.query(PersonalRecord).filter_by(tenant_id=ctx.tenant.id, user_id=ctx.user.id,
                                             type=CARD, record_key="default").first()


def iso(value):
    return value.replace(tzinfo=value.tzinfo or timezone.utc).isoformat() if value else None


def is_open(row):
    return row.status == "open" and datetime.fromisoformat(row.payload["deadline_at"]) > datetime.now(timezone.utc)


def public_row(row):
    public = Opening.model_fields.keys() - {"project_id", "title", "request_key"}
    return {"id": row.id, "title": row.title,
            **{key: row.payload[key] for key in public if key in row.payload}, "open": is_open(row)}


def management_row(row):
    status = row.status
    if status in {"open", "paused", "pending"} and datetime.fromisoformat(row.payload["deadline_at"]) <= datetime.now(timezone.utc):
        status = "expired"
    return {**public_row(row), "status": status, "revision": row.revision, "project_id": row.project_id}


def managed_opening(db, ctx, opening_id):
    if ctx.user.group_code != "Organizer":
        fail(403, "仅主办方可管理招募")
    row = db.query(OperatingRecord).filter_by(kind=OPENING, id=opening_id, tenant_id=ctx.tenant.id).first()
    if not row:
        fail(404, "招募不存在")
    project_access(db, ctx, row.project_id, duty="manage")
    return row


@router.get("/manage/openings")
def managed_openings(ctx=Depends(context), db: Session = Depends(get_db)):
    role = ctx.user.group_code
    if role not in {"Organizer", "root"}:
        fail(403, "缺少招募管理权限")
    entries = db.query(OperatingRecord).filter_by(kind=OPENING, tenant_id=ctx.tenant.id)
    if role == "root":
        rows = [management_row(row) for row in entries.filter_by(status="pending")]
        return json_ok({"openings": [row for row in rows if row["status"] == "pending"], "projects": []})
    grants = db.query(ProjectGrant).filter_by(tenant_id=ctx.tenant.id, user_id=ctx.user.id,
                                             group_code=role, status="active")
    allowed = [grant.project_id for grant in grants if "manage" in (grant.duties or [])]
    projects = db.query(Project).filter(Project.tenant_id == ctx.tenant.id,
        (Project.created_by == ctx.user.id) | Project.id.in_(allowed)).order_by(Project.id.desc()).all()
    rows = entries.filter(OperatingRecord.project_id.in_([project.id for project in projects]))
    return json_ok({"openings": [management_row(row) for row in rows.order_by(OperatingRecord.id.desc())],
                    "projects": [{"id": project.id, "name": project.name} for project in projects]})


@router.post("/manage/openings/{opening_id}")
def change_opening(opening_id: int, body: OpeningState, ctx=Depends(context), db: Session = Depends(get_db)):
    row = managed_opening(db, ctx, opening_id)

    def write():
        status = management_row(row)["status"]
        transitions = {"pause": ({"open"}, "paused"), "resume": ({"paused"}, "open"),
                       "close": ({"pending", "open", "paused"}, "closed")}
        prior, following = transitions[body.action]
        if row.revision != body.revision or status not in prior:
            fail(409, "招募状态或版本已变化")
        row.status = following
        db.flush()
        return management_row(row)
    return json_ok(mutate(db, ctx, f"artist-entry/management/{opening_id}", body, write))


def get_opening(db, opening_id):
    row = db.query(OperatingRecord).filter_by(kind=OPENING, id=opening_id, status="open").first()
    if not row:
        fail(404, "招募不存在或未公开")
    return row


def receipt(row):
    return {"id": row.id, "opening_id": int(row.record_key), "title": row.title,
            "status": row.status, "revision": row.revision, "sent_at": row.payload["sent_at"],
            "card_revision": row.payload["card_revision"], **(row.result or {})}


@router.get("/card")
def card(ctx=Depends(context), db: Session = Depends(get_db)):
    artist(ctx)
    row = get_card(db, ctx)
    return json_ok({"card": row.payload, "revision": row.revision} if row else None)


@router.post("/card")
def save_card(body: SaveCard, ctx=Depends(context), db: Session = Depends(get_db)):
    artist(ctx)

    def write():
        row = get_card(db, ctx)
        if (row.revision if row else None) != body.revision:
            fail(409, "名片版本已变化，请重新读取后保存")
        if row is None:
            row = PersonalRecord(tenant_id=ctx.tenant.id, user_id=ctx.user.id, type=CARD, record_key="default")
            db.add(row)
        row.payload = body.card.model_dump(mode="json")
        db.flush()
        return {"card": row.payload, "revision": row.revision}

    return json_ok(mutate(db, ctx, "artist-entry/card", body, write))


@router.get("/openings")
def openings(db: Session = Depends(get_db)):
    candidates = db.query(OperatingRecord).filter_by(kind=OPENING, status="open").all()
    return json_ok(sorted((public_row(row) for row in candidates if is_open(row)),
                          key=lambda item: datetime.fromisoformat(item["deadline_at"])))


@router.get("/openings/{opening_id}")
def opening(opening_id: int, db: Session = Depends(get_db)):
    return json_ok(public_row(get_opening(db, opening_id)))


@router.post("/openings")
def publish_opening(body: Opening, ctx=Depends(context), db: Session = Depends(get_db)):
    # Project managers stage the explicit public fields; they are hidden until reviewed.
    if ctx.user.group_code != "Organizer":
        fail(403, "仅主办方可发布招募")
    project_access(db, ctx, body.project_id, duty="manage")

    def write():
        fields = body.model_dump(mode="json", exclude={"project_id", "title", "request_key"})
        row = OperatingRecord(tenant_id=ctx.tenant.id, owner_id=ctx.user.id, project_id=body.project_id,
                              kind=OPENING, record_key=body.request_key, title=body.title, status="pending", payload=fields)
        db.add(row)
        db.flush()
        return public_row(row)

    return json_ok(mutate(db, ctx, "artist-entry/opening", body, write))


@router.post("/openings/{opening_id}/approve")
def approve_opening(opening_id: int, body: RequestIn, ctx=Depends(context), db: Session = Depends(get_db)):
    if ctx.user.group_code != "root":
        fail(403, "仅当前空间管理员可核验并公开招募")

    def write():
        row = db.query(OperatingRecord).filter_by(id=opening_id, tenant_id=ctx.tenant.id, kind=OPENING).first()
        if not row:
            fail(404, "招募不存在")
        if row.status != "pending" or datetime.fromisoformat(row.payload["deadline_at"]) <= datetime.now(timezone.utc):
            fail(409, "招募已审核或已截止")
        row.status = "open"
        db.flush()
        return public_row(row)

    return json_ok(mutate(db, ctx, f"artist-entry/approve/{opening_id}", body, write))


@router.get("/applications")
def applications(ctx=Depends(context), db: Session = Depends(get_db)):
    artist(ctx)
    rows = db.query(OperatingRecord).filter_by(tenant_id=ctx.tenant.id, owner_id=ctx.user.id, kind=APPLICATION)
    return json_ok([receipt(row) for row in rows.order_by(OperatingRecord.id.desc())])


@router.post("/openings/{opening_id}/apply")
def apply(opening_id: int, body: Apply, ctx=Depends(context), db: Session = Depends(get_db)):
    artist(ctx)

    def write():
        opening = get_opening(db, opening_id)
        key = str(opening_id)
        row = db.query(OperatingRecord).filter_by(tenant_id=ctx.tenant.id, owner_id=ctx.user.id,
                                                   kind=APPLICATION, record_key=key).first()
        now = datetime.now(timezone.utc)
        supplement = (row and row.status == "needs_more"
                      and (row.result or {}).get("supplement_until")
                      and datetime.fromisoformat(row.result["supplement_until"]) > now)
        if not is_open(opening) and not supplement:
            fail(409, "招募或补件期限已截止")
        if row and not supplement:
            fail(409, "这场招募已有你的投递，请查看回执")
        card = get_card(db, ctx)
        if not card or card.revision != body.card_revision:
            fail(409, "请先保存并核对当前版本的艺人名片")
        if card.payload["format"] not in opening.payload["formats"]:
            fail(422, "名片中的演出形式不符合本场招募要求")
        link = card.payload.get("work_url") if body.share_work else None
        if opening.payload.get("work_required") and not link:
            fail(422, "本场需附作品链接，请在名片填写后选择分享")
        snapshot = {k: card.payload[k] for k in ("name", "city", "format")}
        if link:
            snapshot["work_url"] = link
        value = {"card": snapshot, "card_revision": card.revision, "available": body.available,
                 "reason": body.reason, "sent_at": now.isoformat()}
        if row is None:
            row = OperatingRecord(tenant_id=ctx.tenant.id, owner_id=ctx.user.id, project_id=opening.project_id,
                                  kind=APPLICATION, record_key=key, title=opening.title)
            db.add(row)
        elif supplement:
            value["previous"] = row.payload
        row.payload, row.status, row.result = value, "delivered", {}
        db.flush()
        return receipt(row)

    return json_ok(mutate(db, ctx, f"artist-entry/apply/{opening_id}", body, write))


def review_rows(db, ctx, opening_id):
    opening = managed_opening(db, ctx, opening_id)
    return db.query(OperatingRecord).filter_by(kind=APPLICATION, record_key=str(opening_id),
                                               project_id=opening.project_id)


@router.get("/openings/{opening_id}/applications")
def received(opening_id: int, ctx=Depends(context), db: Session = Depends(get_db)):
    return json_ok([{**receipt(row), "card": row.payload["card"], "available": row.payload["available"],
                     "reason": row.payload["reason"]} for row in review_rows(db, ctx, opening_id)
                    if row.status != "withdrawn"])


@router.post("/openings/{opening_id}/applications/{application_id}")
def review(opening_id: int, application_id: int, body: Review, ctx=Depends(context), db: Session = Depends(get_db)):
    if body.action == "withdrawn":
        artist(ctx)
        query = db.query(OperatingRecord).filter_by(kind=APPLICATION, record_key=str(opening_id),
            owner_id=ctx.user.id, tenant_id=ctx.tenant.id)
    else:
        query = review_rows(db, ctx, opening_id)

    def write():
        row = query.filter_by(id=application_id).first()
        if row is None:
            fail(404, "申请记录不存在")
        if row.revision != body.revision or row.status not in {"delivered", "viewed", "needs_more"}:
            fail(409, "申请状态或版本已变化")
        if body.action == "withdrawn" and row.status != "delivered":
            fail(409, "仅未处理申请可撤回")
        if body.action == "needs_more" and (not body.note.strip() or not body.supplement_until
                or body.supplement_until <= datetime.now(timezone.utc)):
            fail(422, "请说明缺少的材料及补件截止时间")
        if body.action == "invited" and not body.note.strip():
            fail(422, "请填写邀请说明")
        row.status = body.action
        row.result = {"note": body.note, "supplement_until": iso(body.supplement_until)}
        db.flush()
        return receipt(row)
    return json_ok(mutate(db, ctx, f"artist-entry/review/{opening_id}/{application_id}", body, write))
