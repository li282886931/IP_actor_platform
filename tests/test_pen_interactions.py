from types import SimpleNamespace
import pytest
from test_live_analysis import live
from test_role_workspaces import workspace_client
from app.models import DataAsset, DataRecord, DataSource, Project, ProjectGrant, Tenant, TenantMember, User
from app.services.project_data import draft_candidate
from app.services.auth import create_session_token, get_or_create_default_context
from test_project_data import seed

@pytest.mark.parametrize('field,value,unit,expected', [
    ('venue_capacity', {'value': 1800}, '座', 1800),
    ('artist_fee', {'artist_fee': 0}, '元', 0),
    ('ticket_price', {'value': 680}, '元', None),
    ('avg_ticket_price', {'value': True}, '元', None),
    ('venue_capacity', {'value': 2.5}, '人', None),
    ('artist_fee', {'value': -1}, '元', None),
    ('venue_cost', {'value': 100}, '美元', None),
    ('artist_fee', {'value': '100'}, '元', None),
])
def test_typed_candidate_units_and_public_data_boundaries(field,value,unit,expected):
    result=draft_candidate(SimpleNamespace(metric_key=field,unit=unit),value)
    assert (result['value'] if result else None)==expected

def test_candidates_are_opt_in_scoped_and_do_not_change_project(live):
    client,sessions,headers,(pid,_,_)=live
    _,aid=seed(sessions,pid)
    with sessions() as db:
        db.add(DataRecord(tenant_id=db.get(Project,pid).tenant_id,asset_id=aid,
            entity_type='project',entity_id=str(pid),metric_key='venue_capacity',unit='人',
            value_json={'value':1800},record_status='observed'))
        db.commit()
    assert 'draft_candidates' not in client.get(f'/projects/{pid}/data-context',headers=headers).json()['data']
    data=client.get(f'/projects/{pid}/data-context?include_draft_candidates=true',headers=headers).json()['data']
    assert data['draft_candidates'][0]['value']==1800
    assert data['draft_candidates'][0]['status']=='pending'
    assert data['financial_inputs_updated'] is False
    with sessions() as db:
        assert db.get(Project,pid).venue_capacity != 1800
    assert client.get(f'/projects/{pid}/data-context?include_draft_candidates=true').status_code==401

def test_admin_source_review_is_read_only_tenant_scoped(workspace_client):
    client,sessions=workspace_client
    with sessions() as db:
        tenant,root=get_or_create_default_context(db)
        headers={'Authorization':'Bearer '+create_session_token(root.id,tenant.id)}
        other=Tenant(name='外部来源');db.add(other);db.flush()
        source=DataSource(tenant_id=other.id,name='外部私有',source_kind='file',connector_key='file');db.add(source);db.flush()
        db.add(DataAsset(tenant_id=other.id,data_source_id=source.id,asset_type='private',status='verified'))
        db.commit()
        tid=tenant.id
    response=client.get('/workspaces/source-review',headers=headers)
    assert response.status_code==200
    assert all(a['asset_type']!='private' for a in response.json()['data']['assets'])
    assert client.get('/workspaces/source-review').status_code==401
    with sessions() as db:
        user=db.query(User).filter_by(account='b_user').one()
        headers={'Authorization':'Bearer '+create_session_token(user.id,tid)}
    assert client.get('/workspaces/source-review',headers=headers).status_code==403

def test_default_memberships_created_once_do_not_restore_revocations(workspace_client):
    _,sessions=workspace_client
    with sessions() as db:
        tenant,_=get_or_create_default_context(db)
        user=db.query(User).filter_by(account='g_user').one()
        member=db.query(TenantMember).filter_by(tenant_id=tenant.id,user_id=user.id).one()
        assert member.role=='Government'
        db.delete(member);db.commit()
        get_or_create_default_context(db)
        assert db.query(TenantMember).filter_by(tenant_id=tenant.id,user_id=user.id).first() is None

@pytest.mark.parametrize('account,role,route',[('g_user','Government','government'),('investor_user','Investor','investor'),('artist_user','Artist','artist')])
def test_role_projects_require_active_grant_and_investor_finance_duty(workspace_client,account,role,route):
    client,sessions=workspace_client
    with sessions() as db:
        tenant,_=get_or_create_default_context(db)
        user=db.query(User).filter_by(account=account).one()
        from app.models import Artist
        artist=db.query(Artist).first();user.artist_id=artist.id if role=='Artist' else None
        project=Project(tenant_id=tenant.id,name='职责隔离项目',artist_id=artist.id,available_funds=987654)
        db.add(project);db.commit()
        uid,pid,tid=user.id,project.id,tenant.id
        headers={'Authorization':'Bearer '+create_session_token(uid,tid)}
    data=client.get('/workspaces/'+route,headers=headers).json()['data']
    assert pid not in [p['id'] for p in data['projects']]
    with sessions() as db:
        grant=ProjectGrant(tenant_id=tid,project_id=pid,user_id=uid,group_code=role,duties=['collaborate'],status='active')
        db.add(grant);db.commit();gid=grant.id
    data=client.get('/workspaces/'+route,headers=headers).json()['data']
    row=next(p for p in data['projects'] if p['id']==pid)
    assert 'available_funds' not in row
    if role=='Investor':assert row['version'] is None
    with sessions() as db:
        db.get(ProjectGrant,gid).status='revoked';db.commit()
    assert pid not in [p['id'] for p in client.get('/workspaces/'+route,headers=headers).json()['data']['projects']]
