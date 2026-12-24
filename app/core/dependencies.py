from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.auth import RequestContext, resolve_request_context


def project_context(
    db: Session = Depends(get_db),
    authorization: str = Header(default=""),
    x_tenant_id: str = Header(default=""),
) -> RequestContext:
    return resolve_request_context(db, authorization=authorization, tenant_header=x_tenant_id)


def project_write_context(ctx: RequestContext = Depends(project_context)) -> RequestContext:
    if ctx.user.group_code != "Organizer":
        raise HTTPException(403, "只有主办方可以新建或变更项目")
    return ctx
