"""T5.2 (panel items S5, S6): the Client's free times, and site visits kept inside them.

Runs over HTTP inside the rolled-back verification transaction of ``test_role_flow_http``.
"""
from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.core.database import get_engine
from app.models import Project
from app.models.account_security import AdminActivity
from app.models.client_availability import ClientAvailabilitySlot
from app.models.site_visit import SiteVisit
from tests.test_project_messages_http import message_tables, people  # noqa: F401  (fixtures)
from tests.test_role_flow_http import flow, ok  # noqa: F401  (flow is a fixture)


@pytest.fixture(scope='module', autouse=True)
def availability_tables():
    for model in (SiteVisit, ClientAvailabilitySlot):
        model.__table__.create(get_engine(), checkfirst=True)


def _at(days, hour, minute=0):
    return (datetime.now() + timedelta(days=days)).replace(hour=hour, minute=minute, second=0, microsecond=0).isoformat()


def slot(days, start, end):
    return {'starts_at': _at(days, start), 'ends_at': _at(days, end)}


def visit(days, start, end):
    return {'scheduled_start': _at(days, start), 'scheduled_end': _at(days, end)}


@pytest.fixture
def project(people):  # noqa: F811
    base = f"/api/projects/{people['project_id']}"
    return {**people, 'url': f'{base}/availability', 'visits': f'{base}/site-visits'}


def test_past_overlapping_and_unreasonable_times_are_refused(project):
    client, url = project['client'], project['url']
    first = ok(client.post(url, json=slot(3, 9, 12)), 201)
    assert [(s['starts_at'], s['ends_at'], s['has_visit']) for s in first['slots']] == [(_at(3, 9), _at(3, 12), False)]
    refused = {
        'past': slot(-1, 9, 12), 'ends first': slot(4, 12, 9), 'empty': slot(4, 9, 9),
        'inside': slot(3, 10, 11), 'around': slot(3, 8, 13), 'crosses the end': slot(3, 11, 14), 'same': slot(3, 9, 12),
        'too short': {'starts_at': _at(4, 9), 'ends_at': _at(4, 9, 29)},
        'too long': {'starts_at': _at(4, 9), 'ends_at': _at(5, 10)},
        'too far ahead': slot(400, 9, 12), 'no end': {'starts_at': _at(4, 9)}, 'not a time': {**slot(4, 9, 12), 'ends_at': 'noon'},
        'out of range': {'starts_at': '0001-01-01T00:00:00Z', 'ends_at': '0001-01-01T02:00:00Z'},
        'another person': {**slot(4, 9, 12), 'client_user_id': project['ids']['stranger']},
    }
    for reason, body in refused.items():
        assert client.post(url, json=body).status_code == 422, reason
    # Touching is not overlapping; the two become one free time.
    both = ok(client.post(url, json=slot(3, 12, 15)), 201)
    assert len(both['slots']) == 2 and both['windows'] == [slot(3, 9, 15)]
    # A time with a zone is stored as the same moment in local time.
    zoned = datetime.fromisoformat(_at(5, 9)).astimezone().isoformat()
    added = ok(client.post(url, json={'starts_at': zoned, 'ends_at': _at(5, 11)}), 201)
    assert added['slots'][-1]['starts_at'] == _at(5, 9)


def test_the_number_of_upcoming_times_is_limited(project, monkeypatch):
    from app.services import client_availability_service as service
    monkeypatch.setattr(service, 'MAX_UPCOMING', 2)
    for day in (3, 4):
        ok(project['client'].post(project['url'], json=slot(day, 9, 12)), 201)
    assert project['client'].post(project['url'], json=slot(5, 9, 12)).status_code == 422


def test_only_the_projects_client_writes_and_its_team_reads(project, flow):  # noqa: F811
    url, client, admin = project['url'], project['client'], project['admin']
    project['assign']('designer')
    [added] = ok(client.post(url, json=slot(3, 9, 12)), 201)['slots']
    for name in ('client', 'admin', 'designer'):
        data = ok(project[name].get(url))
        assert [s['id'] for s in data['slots']] == [added['id']] and data['client_name'] == 'Client Client'
    for name in ('admin', 'designer'):
        assert project[name].post(url, json=slot(4, 9, 12)).status_code == 403
        assert project[name].delete(f"{url}/{added['id']}").status_code == 403
    assert project['standby'].get(url).status_code == project['stranger'].get(url).status_code == 404
    assert project['stranger'].post(url, json=slot(4, 9, 12)).status_code == 404
    assert project['stranger'].delete(f"{url}/{added['id']}").status_code == 404
    visitor = flow['browser']()
    assert visitor.get(url).status_code == visitor.post(url, json=slot(4, 9, 12)).status_code == 401
    other = {'Origin': 'https://elsewhere.example'}
    assert client.post(url, json=slot(4, 9, 12), headers=other).status_code == 403
    assert client.delete(f"{url}/{added['id']}", headers=other).status_code == 403

    # A reassigned Designer loses access at once.
    project['assign']('standby')
    assert project['designer'].get(url).status_code == 404 and len(ok(project['standby'].get(url))['slots']) == 1

    project['db'].get(Project, project['project_id']).status = 'archived'
    project['db'].flush()
    assert {http.get(url).status_code for http in (client, admin, project['standby'])} == {404}
    assert client.post(url, json=slot(4, 9, 12)).status_code == client.delete(f"{url}/{added['id']}").status_code == 404


def test_a_visit_must_fit_the_given_times_and_any_time_works_without_them(project):
    client, admin, url, visits = (project[key] for key in ('client', 'admin', 'url', 'visits'))
    project['assign']('designer')
    # No times yet: any future time, for the Admin and the Designer.
    ok(admin.post(visits, json=visit(2, 9, 11)), 201)
    ok(client.post(url, json=slot(3, 9, 12)), 201)
    ok(client.post(url, json=slot(3, 12, 15)), 201)
    ok(client.post(url, json=slot(6, 9, 10)), 201)
    for http in (admin, project['designer']):
        for body in (visit(2, 9, 11), visit(3, 8, 10), visit(3, 14, 16), visit(4, 9, 10),
                     {'scheduled_start': _at(3, 14), 'scheduled_end': _at(6, 10)}):
            refused = http.post(visits, json=body)
            assert refused.status_code == 422 and 'not free' in refused.json()['detail']
    ok(project['designer'].post(visits, json=visit(3, 11, 13)), 201)  # across two times that touch
    ok(admin.post(visits, json=visit(6, 9, 10)), 201)  # the whole of one time

    # Times that are all over no longer limit anything.
    for row in project['db'].scalars(select(ClientAvailabilitySlot)):
        row.starts_at, row.ends_at = datetime.now() - timedelta(hours=5), datetime.now() - timedelta(hours=3)
    project['db'].flush()
    assert ok(admin.get(url))['windows'] == []
    ok(admin.post(visits, json=visit(4, 9, 10)), 201)


def test_a_time_with_a_booked_visit_stays_until_the_visit_is_cancelled(project):
    client, admin, url, visits = (project[key] for key in ('client', 'admin', 'url', 'visits'))
    ok(admin.post(visits, json=visit(4, 10, 11)), 201)  # booked before the Client gave any time
    ok(client.post(url, json=slot(3, 9, 12)), 201)
    ids = [s['id'] for s in ok(client.post(url, json=slot(4, 13, 15)), 201)['slots']]
    booked = ok(admin.post(visits, json=visit(3, 9, 10)), 201)
    assert [s['has_visit'] for s in ok(client.get(url))['slots']] == [True, False]
    assert client.delete(f'{url}/{ids[0]}').status_code == 409
    assert [s['id'] for s in ok(client.delete(f'{url}/{ids[1]}'))['slots']] == [ids[0]]
    ok(admin.patch(f"{visits}/{booked['id']}", json={'status': 'cancelled'}))
    assert ok(client.delete(f'{url}/{ids[0]}'))['slots'] == []
    assert client.delete(f'{url}/{ids[0]}').status_code == 404
    logged = project['db'].scalars(select(AdminActivity.action).where(
        AdminActivity.target_type == 'project', AdminActivity.target_id == project['project_id'])).all()
    assert (logged.count('CLIENT_AVAILABILITY_ADDED'), logged.count('CLIENT_AVAILABILITY_REMOVED')) == (2, 2)


def test_times_of_a_replaced_client_stop_counting(project):
    ok(project['client'].post(project['url'], json=slot(3, 9, 12)), 201)
    ok(project['admin'].put(f"/api/projects/{project['project_id']}/assignment", json={
        'client_id': project['ids']['stranger'], 'designer_id': project['ids']['designer'],
        'allocated_budget': '90000', 'blueprint_availability': 'later'}))
    assert ok(project['stranger'].get(project['url']))['slots'] == [] and project['client'].get(project['url']).status_code == 404
    ok(project['admin'].post(project['visits'], json=visit(5, 9, 10)), 201)


def test_a_database_without_the_table_books_visits_as_before(project):
    project['db'].info[('table', 'client_availability_slots')] = False
    listing = ok(project['admin'].get(project['url']))
    assert (listing['slots'], listing['windows'], listing['writable']) == ([], [], False)
    assert project['client'].post(project['url'], json=slot(3, 9, 12)).status_code == 503
    ok(project['admin'].post(project['visits'], json=visit(4, 9, 10)), 201)
    assert project['db'].scalar(select(func.count()).select_from(ClientAvailabilitySlot)) == 0
