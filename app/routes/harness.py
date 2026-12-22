from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import ValidationError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.database import get_db
from app.services import harness, live_analysis
from app.core.responses import json_ok

router = APIRouter()


@router.post('/agent/harness', openapi_extra={'requestBody': {'required': True,
    'content': {'application/json': {'schema': harness.HarnessIn.model_json_schema()}}}})
async def ask(request: Request, db: Session = Depends(get_db),
        authorization: Optional[str] = Header(default=None), x_tenant_id: Optional[str] = Header(default=None)):
    if not authorization:
        raise HTTPException(401, '请先登录')
    limit = 2 * harness.MAX_ENCODED + 16_384
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > limit:
            raise HTTPException(413, '附件和语音各限 6 MB')
        body.extend(chunk)
    try:
        payload = harness.HarnessIn.model_validate_json(body)
    except ValidationError as exc:
        raise HTTPException(422, '提交格式无效，请重新选择文件或检查问题长度') from exc

    def execute():
        context, project = live_analysis.context_for_project(db, authorization, x_tenant_id, payload.project_id)
        return harness.run(db, context, project, payload)

    return json_ok(await run_in_threadpool(execute))
