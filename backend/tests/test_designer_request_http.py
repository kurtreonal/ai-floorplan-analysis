"""T2.3 (panel items S9, S20): the Client requests a Designer; the Admin confirms or changes it.

Runs over HTTP with password sessions, inside the rolled-back verification transaction of
``test_role_flow_http``. All accounts and projects are synthetic.
"""
from uuid import uuid4

from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)


def _request(marker, designer_id=None):
    return dict(name=f'Designer request {marker} {uuid4().hex[:6]}', location='Quezon City', contact_number='0917 555 0101',
                blueprint_availability='unavailable', allocated_budget='90000', service_category='renovation',
                service_scopes=['electrical'], preferred_designer_id=designer_id, request_id=str(uuid4()))


def test_client_requests_a_designer_and_admin_confirms_or_changes_it(flow):
    marker = flow['marker']
    admin, client = flow['browser'](), flow['browser']()
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    first = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker + 'a')), 201)
    second = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker + 'b')), 201)
    removed = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker + 'c')), 201)
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    revision = next(row['revision'] for row in ok(admin.get('/api/admin/accounts')) if row['id'] == removed['id'])
    ok(admin.request('DELETE', f"/api/admin/accounts/{removed['id']}", json={'expected_revision': revision}))
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')

    # Clients choose only from active Designer accounts, by name (S20: Admin creates them).
    offered = ok(client.get('/api/client/designers'))
    assert {first['id'], second['id']} <= {row['id'] for row in offered}
    assert removed['id'] not in {row['id'] for row in offered}
    assert all(set(row) == {'id', 'name'} for row in offered)
    for unavailable in (removed['id'], 999_999_999, client_id):
        assert client.post('/api/client/projects', json=_request(marker, unavailable)).status_code == 422

    def submit(designer_id):
        return ok(client.post('/api/client/projects', json=_request(marker, designer_id)), 201)['id']

    def listed(project_id):
        return next(row for row in ok(client.get('/api/client/projects')) if row['id'] == project_id)

    def assign(project_id, designer_id):
        ok(admin.put(f'/api/projects/{project_id}/assignment', json={
            'client_id': client_id, 'designer_id': designer_id, 'blueprint_availability': 'unavailable'}))

    def notes(project_id):
        return {row['stage']: row['note'] for row in ok(admin.get(f'/api/projects/{project_id}/workflow'))['history']}

    # 1. A request is shown to the Client as a request until the Admin decides.
    changed = submit(first['id'])
    row = listed(changed)
    assert (row['requested_designer_name'], row['assigned_designer_name']) == (first['display_name'], None)
    assert notes(changed)['submitted'] == f"Client submitted a project request and asked for {first['display_name']}."

    # 2. The Admin changes it; the Client sees the final choice beside their request.
    assign(changed, second['id'])
    row = listed(changed)
    assert (row['requested_designer_name'], row['assigned_designer_name']) == (first['display_name'], second['display_name'])
    assert notes(changed)['for_design'] == f"Admin assigned {second['display_name']}; the Client asked for {first['display_name']}."

    # 3. The Admin confirms a request.
    confirmed = submit(second['id'])
    assign(confirmed, second['id'])
    assert listed(confirmed)['assigned_designer_name'] == second['display_name']
    assert notes(confirmed)['for_design'] == f"Admin confirmed the requested Designer, {second['display_name']}."

    # 4. No preference: both events say so plainly.
    open_choice = submit(None)
    assert listed(open_choice)['requested_designer_name'] is None
    assert notes(open_choice)['submitted'] == 'Client submitted a project request with no Designer preference.'
    assign(open_choice, first['id'])
    assert notes(open_choice)['for_design'] == f"Admin assigned {first['display_name']}."
