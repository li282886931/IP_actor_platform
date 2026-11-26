from fastapi import APIRouter, Depends, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.database import get_db
from app.services.auth import resolve_request_context
from app.services import surveys as service
from app.models.surveys import Survey
from app.schemas.surveys import SurveyConfig, EditSurvey, Revision, StateAction, PhoneIdentity, VerifyPhone, SubmitAnswers, ReceiptQuery
from app.services import survey_identity as identity
from app.services import survey_submissions as submissions

class SurveyRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()
        async def validated(request):
            try:
                return await handler(request)
            except RequestValidationError as exc:
                fields = {
                    "phone_limit": "每手机号累计次数须为1至100的整数",
                    "phone_mode": "请选择短信验证或自行填写手机号",
                    "phone": "请填写有效手机号", "consent": "请同意手机号用途说明",
                    "code": "验证码须为6位数字", "title": "请填写有效标题",
                    "questions": "请检查题目及选项配置", "answers": "请检查答案格式",
                    "revision": "请刷新页面取得最新修订号", "version": "请刷新问卷取得有效版本",
                    "reason": "请填写不超过1000字的作废原因",
                }
                first = exc.errors()[0] if exc.errors() else {}
                location = first.get("loc", ())
                message = next((fields[key] for key in location if key in fields), "请检查输入字段、格式和筛选条件")
                original = first.get("msg", "")
                if any("\u4e00" <= char <= "\u9fff" for char in original):
                    message = original.removeprefix("Value error, ")
                service.fail(422, "问卷输入不符合要求：" + message)
        return validated


router = APIRouter(tags=["调查问卷"], route_class=SurveyRoute)


def context(db=Depends(get_db), authorization: str = Header(default=""),
            x_tenant_id: str | None = Header(default=None)):
    ctx = resolve_request_context(db, authorization=authorization, tenant_header=x_tenant_id)
    service.require_owner_role(ctx)
    return ctx


def saved(db, row):
    try:
        db.commit()
    except StaleDataError:
        db.rollback()
        service.fail(409, "问卷已被更新，请刷新后重试")
    return {"code": 0, "data": service.detail(db, row)}


@router.get("/surveys")
def list_surveys(db: Session = Depends(get_db), ctx=Depends(context)):
    rows = db.query(Survey).filter_by(tenant_id=ctx.tenant.id, owner_id=ctx.user.id).order_by(
        Survey.updated_at.desc(), Survey.id.desc()).all()
    return {"code": 0, "data": {"items": [service.detail(db, row) for row in rows],
                              "total": len(rows), "sms_configured": service.sms_configured(),
                              "public_base_url": service.os.environ.get("SURVEY_PUBLIC_BASE_URL", "")}}


@router.post("/surveys")
def create_survey(body: SurveyConfig, db: Session = Depends(get_db), ctx=Depends(context)):
    row = service.create(db, ctx, body.model_dump(mode="json"))
    return saved(db, row)


@router.get("/surveys/{survey_id}")
def get_survey(survey_id: int, db: Session = Depends(get_db), ctx=Depends(context)):
    return {"code": 0, "data": service.detail(db, service.owned(db, ctx, survey_id))}


@router.patch("/surveys/{survey_id}")
def edit_survey(survey_id: int, body: EditSurvey, db: Session = Depends(get_db), ctx=Depends(context)):
    row = service.owned(db, ctx, survey_id)
    service.edit(db, ctx, row, body)
    return saved(db, row)


@router.post("/surveys/{survey_id}/publish")
def publish_survey(survey_id: int, body: Revision, db: Session = Depends(get_db), ctx=Depends(context)):
    row = service.owned(db, ctx, survey_id)
    service.publish(db, ctx, row, body.revision)
    return saved(db, row)


@router.post("/surveys/{survey_id}/state")
def state_survey(survey_id: int, body: StateAction, db: Session = Depends(get_db), ctx=Depends(context)):
    row = service.owned(db, ctx, survey_id)
    service.change_state(db, ctx, row, body)
    return saved(db, row)


@router.post("/surveys/{survey_id}/copy")
def copy_survey(survey_id: int, db: Session = Depends(get_db), ctx=Depends(context)):
    source = service.owned(db, ctx, survey_id)
    config = service.copy.deepcopy(source.draft_config)
    config["title"] = config["title"][:195] + "（副本）"
    row = service.create(db, ctx, config)
    return saved(db, row)


@router.get("/public/surveys/{token}")
def get_public_survey(token: str, db: Session = Depends(get_db)):
    return {"code": 0, "data": service.public_detail(db, service.public_survey(db, token))}


@router.post("/public/surveys/{token}/identify")
def identify_phone(token: str, body: PhoneIdentity, db: Session = Depends(get_db)):
    return {"code": 0, "data": identity.identify(db, service.public_survey(db, token), body.phone)}


@router.post("/public/surveys/{token}/phone-challenges")
def challenge_phone(token: str, body: PhoneIdentity, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "unknown"
    return {"code": 0, "data": identity.challenge(db, service.public_survey(db, token), body.phone, ip)}


@router.post("/public/surveys/{token}/verify-phone")
def verify_phone(token: str, body: VerifyPhone, db: Session = Depends(get_db)):
    return {"code": 0, "data": identity.verify(db, service.public_survey(db, token), body.challenge_id, body.code)}


@router.post("/public/surveys/{token}/submissions")
def submit_survey(token: str, body: SubmitAnswers, db: Session = Depends(get_db)):
    try:
        result = submissions.submit(db, token, body)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"code": 0, "data": result}


@router.post("/public/surveys/{token}/submission-receipts")
def submission_receipt(token: str, body: ReceiptQuery, db: Session = Depends(get_db)):
    return {"code": 0, "data": submissions.receipt(db, token, body.receipt_token)}
