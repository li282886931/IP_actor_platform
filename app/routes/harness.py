import asyncio
import json
import logging
from typing import Optional

from anyio import CancelScope
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import ValidationError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.database import get_db
from app.services import harness, live_analysis
from app.services.auth import resolve_request_context
from app.core.responses import json_ok

router = APIRouter()
logger = logging.getLogger(__name__)


async def harness_events(db, context, project, payload):
    loop = asyncio.get_running_loop()
    events = asyncio.Queue()

    def execute():
        def progress(event, message):
            loop.call_soon_threadsafe(events.put_nowait, {'event': event, 'message': message})

        try:
            progress('progress', '已确认项目访问权限' if project else '已进入通用问答')
            result = harness.run(db, context, project, payload, progress)
            loop.call_soon_threadsafe(events.put_nowait, {'event': 'final', 'data': result})
        except HTTPException as exc:
            loop.call_soon_threadsafe(events.put_nowait, {
                'event': 'error', 'status': exc.status_code, 'message': exc.detail,
            })
        except Exception:
            logger.exception('Project question stream failed')
            loop.call_soon_threadsafe(events.put_nowait, {'event': 'error', 'message': '研判失败，请重试。'})

    worker = asyncio.create_task(run_in_threadpool(execute))
    try:
        while True:
            try:
                event = await asyncio.wait_for(events.get(), timeout=10)
            except TimeoutError:
                yield ': keep-alive\n\n'
                continue
            yield f'data: {json.dumps(event, ensure_ascii=False)}\n\n'
            if event['event'] in {'final', 'error'}:
                break
    finally:
        # The request session must outlive the synchronous worker, even on disconnect.
        with CancelScope(shield=True):
            await worker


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

    def scope():
        if payload.project_id is not None:
            return live_analysis.context_for_project(db, authorization, x_tenant_id, payload.project_id)
        context = resolve_request_context(db, authorization=authorization, tenant_header=x_tenant_id)
        if payload.reads:
            raise HTTPException(403, '通用问答不能读取项目数据源')
        return context, None

    if 'text/event-stream' in request.headers.get('accept', ''):
        context, project = await run_in_threadpool(scope)
        return StreamingResponse(harness_events(db, context, project, payload), media_type='text/event-stream',
                                 headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'})

    def execute():
        context, project = scope()
        return harness.run(db, context, project, payload)

    return json_ok(await run_in_threadpool(execute))
