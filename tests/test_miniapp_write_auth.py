import pytest
from test_live_analysis import live
from app.models import Project, ProjectVersion


@pytest.mark.parametrize('operation', ['create', 'version', 'calculate'])
def test_miniapp_missing_session_cannot_write(live, operation):
    client, sessions, _, (pid, _, _) = live
    paths = {'create': '/projects', 'version': f'/projects/{pid}/versions',
             'calculate': '/finance/calculate'}
    body = {'project_id': pid} if operation == 'calculate' else {'name': '权限校验'}
    with sessions() as db:
        before = (db.query(Project).count(), db.query(ProjectVersion).count(), db.get(Project, pid).current_version_id)
    response = client.post(paths[operation], headers={'X-Client-Source': 'mp'}, json=body)
    assert response.status_code == 401
    with sessions() as db:
        after = (db.query(Project).count(), db.query(ProjectVersion).count(), db.get(Project, pid).current_version_id)
    assert after == before


def test_miniapp_valid_session_can_save_intent(live):
    client, sessions, headers, _ = live
    response = client.post('/projects', headers={**headers, 'X-Client-Source': 'mp'},
                           json={'name': '真实账号意向', 'city': '杭州'})
    assert response.status_code == 200
    with sessions() as db:
        project = db.get(Project, response.json()['data']['id'])
        assert project.city == '杭州'
