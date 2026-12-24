from app.models import Artist, ProjectWorkEvent
from app.services.seeding import seed_initial_data
from test_live_analysis import live


def test_ticket_preview_and_idempotent_save_through_project_api(live):
    client, sessions, headers, (pid, _, _) = live
    path = f'/projects/{pid}/ticket-scenarios'
    body = {'request_key': 'ticket-scenarios-001', 'total_cost': 1000, 'net_ticket_rate': .8,
            'gift_cost_in_budget': True, 'tickets': [
                {'name': '内场', 'price': 100, 'seats': 100, 'gifts': 5,
                 'sales': {'conservative': 10, 'base': 20, 'optimistic': 30}}]}
    assert client.post(path, json=body).status_code == 401
    response = client.post(path, json=body, headers=headers)
    assert response.status_code == 200, response.text
    result = response.json()['data']['result']
    assert [row['profit'] for row in result['scenarios']] == [-200, 600, 1400]
    assert result['pure_breakeven'] == 1000 / 7600
    assert client.get(path, headers=headers).json()['data'] is None
    url = path + '?persist=true'
    saved = client.post(url, json=body, headers=headers)
    assert saved.status_code == 200, saved.text
    saved_id = saved.json()['data']['id']
    assert client.post(url, json=body, headers=headers).json()['data']['id'] == saved_id
    assert client.post(url, json={**body, 'request_key': 'other-ticket-key'}, headers=headers).json()['data']['id'] == saved_id
    assert client.get(path, headers=headers).json()['data']['id'] == saved_id
    body['tickets'][0]['sales']['optimistic'] = 96
    assert client.post(path, json=body, headers=headers).status_code == 422
    with sessions() as db:
        assert db.query(ProjectWorkEvent).filter_by(event_type='supplement_ticket_scenario').count() == 1


def test_restart_seeding_preserves_collected_artist_profile(live):
    _, sessions, _, _ = live
    with sessions() as db:
        artist = db.query(Artist).filter_by(name='周杰伦').one()
        artist.profile = {'public_ranking': {'rank': 3}}
        artist.heat_score = 65
        db.commit()
        seed_initial_data(db)
        db.refresh(artist)
        assert artist.profile == {'public_ranking': {'rank': 3}}
        assert artist.heat_score == 65
