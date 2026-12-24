import pytest
from test_main import make_test_client, app_module, auth_routes, wechat_integration
from app.models import User


@pytest.fixture
def login_api(monkeypatch):
    client, sessions = make_test_client(monkeypatch)
    monkeypatch.setattr(auth_routes, 'validate_captcha_challenge', lambda *args: True)
    try:
        yield client, sessions
    finally:
        app_module.app.dependency_overrides.clear()


@pytest.mark.parametrize('path,headers,account,status', [
    ('/auth/miniapp-login', {}, 'root', 403),
    ('/auth/web-login', {'X-Client-Source': 'mp'}, 'root', 403),
    ('/auth/web-login', {}, 'root', 200),
    ('/auth/miniapp-login', {}, 'b_user', 200),
    ('/auth/web-login', {'X-Client-Source': 'mp'}, 'investor_user', 200),
])
def test_password_login_respects_client_and_role(login_api, path, headers, account, status):
    client, _ = login_api
    response = client.post(path, headers=headers, json={
        'account': account, 'password': '123456', 'captcha_id': 'test', 'captcha_code': 'TEST',
    })
    assert response.status_code == status
    if status == 200:
        assert response.json()['data']['token']
    else:
        assert 'data' not in response.json()
        assert 'Web' in response.json()['detail']


def test_mobile_role_format_does_not_change_saved_role(login_api):
    client, sessions = login_api
    body = dict(account='b_user', password='123456',captcha_id='test',captcha_code='TEST')
    for extra, expected in [({},'B'), ({'X-Role-Format':'words'}, 'Organizer'),
                            ({'Referer':'https://ruiyinchang.com/h5/'},'Organizer')]:
        headers = {'X-Client-Source':'mp', **extra}
        result = client.post('/auth/miniapp-login', headers=headers, json=body).json()['data']
        assert result['user']['group_code'] == result['user']['role'] == expected
        overview = client.get('/collaboration', headers={**headers,'Authorization':'Bearer '+result['token']}).json()['data']
        assert overview['role'] == expected
    with sessions() as db:
        assert db.query(User).filter_by(account='b_user').one().group_code == 'Organizer'


def test_phone_login_denies_admin_without_binding_or_profile_update(login_api, monkeypatch):
    client, sessions = login_api
    with sessions() as db:
        user = db.query(User).filter_by(account='root').one()
        user.phone = '13800008888'
        db.commit()
        before = (user.openid, user.unionid, user.name)
    monkeypatch.setattr(wechat_integration, 'exchange_wechat_login_code', lambda *_: {'openid':'new-id','unionid':'new-union'})
    monkeypatch.setattr(wechat_integration, 'fetch_wechat_phone_number', lambda *_: '13800008888')
    response = client.post('/auth/wechat-login', json={'code':'login','phone_code':'phone','name':'新昵称'})
    assert response.status_code == 403 and 'data' not in response.json()
    with sessions() as db:
        user = db.query(User).filter_by(account='root').one()
        assert (user.openid, user.unionid, user.name) == before
