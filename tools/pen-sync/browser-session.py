"""Run only inside the existing production backend; issue short-lived QA sessions.
Read existing accounts and membership without creating or changing business data.
Output contains credentials: redirect to a mode-0600 temporary file, never logs.
"""
import os,json
from deploy.bootstrap import runtime_environment
os.environ.update(runtime_environment(os.environ))
from app.database import SessionLocal
from app.models import User,Tenant,TenantMember,Project
from app.services import serialize_user
from app.services.auth import create_session_token
from app import config
from app.services.live_analysis import context_for_project
from app.services.collaboration import project_access
from fastapi import HTTPException
config.TOKEN_TTL_SECONDS=1800
with SessionLocal() as db:
    results=[]
    for group in ['Organizer','Investor','Brand','Government','Artist','Audience','root']:
        user=db.query(User).join(TenantMember,TenantMember.user_id==User.id).filter(User.group_code==group,User.status=='active').order_by(User.id).first()
        if not user:continue
        membership=db.query(TenantMember).filter(TenantMember.user_id==user.id).first()
        if not membership:continue
        tenant=db.query(Tenant).filter(Tenant.id==membership.tenant_id).one()
        project=db.query(Project).filter(Project.tenant_id==tenant.id).order_by(Project.id).first()
        if group in ['Organizer','Investor']:
            selected=None
            for candidate in db.query(User).join(TenantMember,TenantMember.user_id==User.id).filter(User.group_code==group,User.status=='active').order_by(User.id):
                for candidate_membership in db.query(TenantMember).filter(TenantMember.user_id==candidate.id):
                    for candidate_project in db.query(Project).filter(Project.tenant_id==candidate_membership.tenant_id):
                        try:
                            ctx,_=context_for_project(db,'Bearer '+create_session_token(candidate.id,candidate_membership.tenant_id),str(candidate_membership.tenant_id),candidate_project.id)
                            project_access(db,ctx,candidate_project.id,duty='finance')
                        except HTTPException:continue
                        selected=(candidate,candidate_membership,candidate_project)
                        break
                    if selected:break
                if selected:break
            if selected:
                user,membership,project=selected
                tenant=db.query(Tenant).filter(Tenant.id==membership.tenant_id).one()
        results.append({'token':create_session_token(user.id,tenant.id),'user':serialize_user(user),'current_tenant':{'id':tenant.id,'name':tenant.name},'project_id':project.id if project else None})
    print(json.dumps(results,ensure_ascii=False))
