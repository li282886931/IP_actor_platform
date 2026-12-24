import pytest
from test_main import make_test_client, app_module
from app.models import Artist, User
from app.services.auth import get_or_create_default_context, create_session_token


@pytest.fixture
def group_client(monkeypatch):
    client, sessions = make_test_client(monkeypatch)
    with sessions() as db:
        tenant, admin = get_or_create_default_context(db)
        user = db.query(User).filter_by(account='b_user').one()
        artist = db.query(Artist).first()
        headers = {'Authorization': 'Bearer ' + create_session_token(admin.id, tenant.id)}
        ids = user.id, artist.id, tenant.id
    yield client, sessions, headers, ids
    app_module.app.dependency_overrides.clear()


@pytest.mark.parametrize('group', ['Organizer', 'Investor', 'Brand', 'Government', 'Artist', 'Audience'])
def test_admin_can_update_business_group_without_changing_profile(group_client, group):
    client, sessions, headers, (uid, aid, _) = group_client
    with sessions() as db:
        user = db.get(User, uid)
        before = user.account, user.name, user.phone, user.password_hash, user.status
    response = client.patch(f'/users/{uid}', headers=headers,
                            json={'group_code': group, 'artist_id': aid if group == 'Artist' else None})
    assert response.status_code == 200
    assert response.json()['data']['group_code'] == group
    with sessions() as db:
        user = db.get(User, uid)
        assert (user.account, user.name, user.phone, user.password_hash, user.status) == before
        assert user.artist_id == (aid if group == 'Artist' else None)


def test_invalid_or_unauthorized_group_change_does_not_persist(group_client):
    client, sessions, headers, (uid, _, tid) = group_client
    assert client.patch(f'/users/{uid}', json={'group_code': 'Government'}).status_code == 401
    user_headers = {'Authorization': 'Bearer ' + create_session_token(uid, tid)}
    assert client.patch(f'/users/{uid}', headers=user_headers, json={'group_code': 'Government'}).status_code == 403
    assert client.patch(f'/users/{uid}', headers=headers, json={'group_code': 'unknown'}).status_code == 400
    assert client.patch(f'/users/{uid}', headers=headers, json={'group_code': 'Artist', 'artist_id': 999999}).status_code == 400
    with sessions() as db:
        assert db.get(User, uid).group_code == 'Organizer'


def test_admin_updates_profile_password_and_group_in_one_submission(group_client):
    from app.services.auth import verify_password
    client, sessions, headers, (uid, _, _) = group_client
    response = client.patch(f'/users/{uid}', headers=headers, json={
        'name': '更新姓名', 'phone': '13800001111', 'password': 'new-password-123',
        'group_code': 'Investor', 'artist_id': None,
    })
    assert response.status_code == 200
    assert response.json()['code'] == 0
    assert 'password' not in response.json()['data']
    with sessions() as db:
        user = db.get(User, uid)
        assert (user.name, user.phone, user.group_code) == ('更新姓名', '13800001111', 'Investor')
        assert verify_password('new-password-123', user.password_hash)
    assert client.patch(f'/users/{uid}', headers=headers, json={'name': '仅改姓名'}).status_code == 200
    with sessions() as db:
        user = db.get(User, uid)
        assert user.name == '仅改姓名'
        assert user.phone == '13800001111' and user.group_code == 'Investor'
        assert verify_password('new-password-123', user.password_hash)
