from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.routes.surveys import context, SurveyRoute
from app.services import survey_reporting as service
from app.services import surveys

router = APIRouter(tags=["调查问卷报表"], route_class=SurveyRoute)


class InvalidateSubmission(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["invalid"]
    reason: str = Field(min_length=1, max_length=1000)


def selection(version: int | None = Query(default=None, ge=1), status: str = "valid",
              start_at: str | None = None, end_at: str | None = None):
    return {"version": version, "status": status, "start_at": start_at, "end_at": end_at}


@router.get("/surveys/{survey_id}/submissions")
def submissions(survey_id: int, params=Depends(selection),
                db: Session = Depends(get_db), ctx=Depends(context)):
    row = surveys.owned(db, ctx, survey_id)
    filters = service.filters(db, row, **params)
    return {"code": 0, "data": service.submission_list(db, row, filters)}


@router.get("/surveys/{survey_id}/stats")
def stats(survey_id: int, params=Depends(selection),
          db: Session = Depends(get_db), ctx=Depends(context)):
    row = surveys.owned(db, ctx, survey_id)
    filters = service.filters(db, row, **params)
    return {"code": 0, "data": service.stats(db, row, filters)}


@router.patch("/surveys/{survey_id}/submissions/{submission_id}")
def invalidate(survey_id: int, submission_id: int, body: InvalidateSubmission,
               db: Session = Depends(get_db), ctx=Depends(context)):
    row = surveys.owned(db, ctx, survey_id)
    data = service.invalidate(db, ctx, row, submission_id, body.reason)
    db.commit()
    return {"code": 0, "data": data}


@router.get("/surveys/{survey_id}/export")
def export(survey_id: int, format: str = "csv", params=Depends(selection),
           db: Session = Depends(get_db), ctx=Depends(context)):
    row = surveys.owned(db, ctx, survey_id)
    filters = service.filters(db, row, **params)
    content, media_type = service.export(db, ctx, row, filters, format)
    db.commit()
    return Response(content=content, media_type=media_type, headers={
        "Content-Disposition": f'attachment; filename="survey-{row.id}.{format}"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    })
