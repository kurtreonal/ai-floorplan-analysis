"""T3.2a (panel items S21, S6): site visits scheduled by the Admin or the assigned Designer.

Visits must start in the future and end after they start. A scheduled visit can be marked
completed (once it has started) or cancelled. Runs over HTTP inside the rolled-back
verification transaction of ``test_role_flow_http``.
"""
from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models.account_security import AdminActivity
from app.models.site_visit import SiteVisit
from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)


@pytest.fixture(scope='module', autouse=True)
def site_visit_table():
    # Additive table, created on its own connection before any test transaction opens.
    from app.core.database import get_engine
    SiteVisit.__table__.create(get_engine(), checkfirst=True)


def _at(days, hour):
    return (datetime.now() + timedelta(days=days)).replace(hour=hour, minute=0, second=0, microsecond=0).isoformat()


def test_site_visits_are_future_and_kept_to_admin_and_assigned_designer(flow):
    marker = flow['marker']
    admin, designer, other, client = (flow['browser']() for _ in range(4))
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    designer_id = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker)), 201)['id']
    ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker + 'x')), 201)
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    sign_in(designer, f'designer-{marker}', PASSWORDS['DESIGNER'], 'DESIGNER')
    sign_in(other, f'designer-{marker}x', PASSWORDS['DESIGNER'], 'DESIGNER')
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')
    project_id = ok(client.post('/api/client/projects', json=dict(
        name=f'Site visit {marker}', location='Quezon City', contact_number='0917 555 0101',
        blueprint_availability='later', allocated_budget='90000', service_category='renovation',
        service_scopes=['electrical'], request_id=str(uuid4()))), 201)['id']
    ok(admin.post(f'/api/projects/{project_id}/workflow', json={'stage': 'for_validation'}))
    visits = f'/api/projects/{project_id}/site-visits'

    # Past start, or an end not after the start: 422.
    assert admin.post(visits, json={'scheduled_start': _at(-1, 9), 'scheduled_end': _at(-1, 11)}).status_code == 422
    assert admin.post(visits, json={'scheduled_start': _at(2, 11), 'scheduled_end': _at(2, 9)}).status_code == 422
    first = ok(admin.post(visits, json={'scheduled_start': _at(2, 9), 'scheduled_end': _at(2, 11), 'notes': 'Meet at the gate.'}), 201)
    assert (first['status'], first['notes'], first['scheduled_start']) == ('scheduled', 'Meet at the gate.', _at(2, 9))
    workflow = ok(admin.get(f'/api/projects/{project_id}/workflow'))
    assert workflow['stage'] == 'site_visit_scheduled'
    assert workflow['history'][-1]['note'].startswith('Site visit scheduled for ')
    [row] = [p for p in ok(client.get('/api/client/projects')) if p['id'] == project_id]
    assert row['next_site_visit'] == {'scheduled_start': _at(2, 9), 'scheduled_end': _at(2, 11)}

    # Only the Admin and the assigned Designer; Clients never write.
    assert designer.get(visits).status_code == 404  # not assigned yet
    ok(admin.put(f'/api/projects/{project_id}/assignment', json={
        'client_id': client_id, 'designer_id': designer_id, 'blueprint_availability': 'later'}))
    assert [v['id'] for v in ok(designer.get(visits))] == [first['id']]
    second = ok(designer.post(visits, json={'scheduled_start': _at(3, 13), 'scheduled_end': _at(3, 14)}), 201)
    assert other.get(visits).status_code == 404
    assert client.get(visits).status_code == 403
    assert client.post(visits, json={'scheduled_start': _at(4, 9), 'scheduled_end': _at(4, 10)}).status_code == 403

    # Completed only once it has started; cancelled only while scheduled.
    assert admin.patch(f"{visits}/{first['id']}", json={'status': 'completed'}).status_code == 409
    assert ok(designer.patch(f"{visits}/{second['id']}", json={'status': 'cancelled'}))['status'] == 'cancelled'
    assert designer.patch(f"{visits}/{second['id']}", json={'status': 'cancelled'}).status_code == 409
    visit = flow['db'].get(SiteVisit, first['id'])
    visit.scheduled_start, visit.scheduled_end = datetime.now() - timedelta(hours=2), datetime.now() - timedelta(hours=1)
    flow['db'].flush()
    done = ok(admin.patch(f"{visits}/{first['id']}", json={'status': 'completed', 'notes': 'Panel location confirmed.'}))
    assert (done['status'], done['notes']) == ('completed', 'Panel location confirmed.')
    [row] = [p for p in ok(client.get('/api/client/projects')) if p['id'] == project_id]
    assert row['next_site_visit'] is None

    # The Client's own list has every visit, newest first, and never the internal notes.
    mine = f'/api/client/projects/{project_id}/site-visits'
    assert ok(client.get(mine)) == [
        {'id': second['id'], 'scheduled_start': _at(3, 13), 'scheduled_end': _at(3, 14), 'status': 'cancelled'},
        {'id': first['id'], 'scheduled_start': done['scheduled_start'], 'scheduled_end': done['scheduled_end'], 'status': 'completed'}]
    assert admin.get(mine).status_code == designer.get(mine).status_code == 403
    ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker + 'y')), 201)
    stranger = flow['browser']()
    sign_in(stranger, f'client-{marker}y', PASSWORDS['CLIENT'], 'CLIENT')
    assert stranger.get(mine).status_code == stranger.get(f'/api/client/projects/{project_id}/timeline').status_code == 404

    actions = flow['db'].scalars(select(AdminActivity.action).where(
        AdminActivity.target_type == 'project', AdminActivity.target_id == project_id)).all()
    assert {'SITE_VISIT_SCHEDULED', 'SITE_VISIT_COMPLETED', 'SITE_VISIT_CANCELLED'} <= set(actions)
