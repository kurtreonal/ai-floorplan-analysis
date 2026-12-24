"""T3.1a (panel item S19): Admin checks a Client request's required fields, then Validates or
Returns it with a note. Both record a workflow event and an activity entry.

Runs over HTTP inside the rolled-back verification transaction of ``test_role_flow_http``.
"""
import io
from uuid import uuid4

from PIL import Image
from sqlalchemy import select

from app.models.account_security import AdminActivity
from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)


def _png():
    buffer = io.BytesIO()
    Image.new('RGB', (64, 48), (90, 90, 90)).save(buffer, format='PNG')
    return buffer.getvalue()


def test_missing_fields_block_validate_and_return_needs_a_note(flow):
    marker = flow['marker']
    admin, client = flow['browser'](), flow['browser']()
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')
    # "Available now" but no file sent yet: the floor-plan files item is missing.
    project_id = ok(client.post('/api/client/projects', json=dict(
        name=f'Validation {marker}', location='Quezon City', contact_number='0917 555 0101',
        blueprint_availability='available_now', allocated_budget='90000', service_category='renovation',
        service_scopes=['electrical'], request_id=str(uuid4()))), 201)['id']
    url = f'/api/projects/{project_id}/workflow'

    summary = ok(admin.get(url))
    assert summary['stage'] == 'submitted'
    assert {item['key']: item['complete'] for item in summary['checklist']} == {
        'name': True, 'location': True, 'contact_number': True, 'service_category': True,
        'service_scopes': True, 'allocated_budget': True, 'blueprint_availability': True, 'floor_plans': False}

    blocked = admin.post(url, json={'stage': 'for_validation'})
    assert blocked.status_code == 422
    assert blocked.json()['detail']['error']['details']['missing'] == ['Floor-plan files']
    assert ok(admin.get(url))['stage'] == 'submitted'

    # Returning needs a note telling the Client what to change.
    assert admin.post(url, json={'stage': 'returned_to_client'}).status_code == 422
    assert admin.post(url, json={'stage': 'returned_to_client', 'note': '   '}).status_code == 422
    note = 'Please upload the ground-floor plan you marked as available.'
    assert ok(admin.post(url, json={'stage': 'returned_to_client', 'note': note}))['stage'] == 'returned_to_client'
    [row] = [p for p in ok(client.get('/api/client/projects')) if p['id'] == project_id]
    assert (row['workflow_stage'], row['return_note']) == ('returned_to_client', note)
    # Who returned it, and when: the time the Admin's own history shows.
    returned = ok(admin.get(url))['history'][-1]
    assert (row['returned_by_name'], row['returned_at']) == ('Flow Admin', returned['created_at'])

    # The Client sends the file; the checklist is complete and Validate succeeds.
    ok(client.post(f'/api/client/projects/{project_id}/floor-plans', data={'request_id': str(uuid4()), 'layout_types': ['lighting']},
                   files={'file': ('ground.png', _png(), 'image/png')}), 201)
    validated = ok(admin.post(url, json={'stage': 'for_validation'}))
    assert (validated['stage'], validated['label']) == ('for_validation', 'Validated')
    assert all(item['complete'] for item in validated['checklist'])
    [row] = [p for p in ok(client.get('/api/client/projects')) if p['id'] == project_id]
    assert (row['return_note'], row['returned_by_name'], row['returned_at']) == (None, None, None)

    actions = flow['db'].scalars(select(AdminActivity.action).where(
        AdminActivity.target_type == 'project', AdminActivity.target_id == project_id)).all()
    assert {'REQUEST_RETURNED', 'REQUEST_VALIDATED'} <= set(actions)


def test_only_the_client_edits_a_returned_request_and_sends_it_again(flow):
    """T3.1b (S19): Return reopens editing for the Client only; saving sends the request again."""
    from decimal import Decimal
    marker = flow['marker']
    admin, client, designer = flow['browser'](), flow['browser'](), flow['browser']()
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    for role, http in (('CLIENT', client), ('DESIGNER', designer)):
        ok(admin.post('/api/admin/accounts', json=account(role, marker)), 201)
        sign_in(http, f'{role.lower()}-{marker}', PASSWORDS[role], role)
    project_id = ok(client.post('/api/client/projects', json=dict(
        name=f'Resubmit {marker}', location='Quezon City', contact_number='0917 555 0101',
        blueprint_availability='later', allocated_budget='90000', service_category='renovation',
        service_scopes=['electrical'], request_id=str(uuid4()))), 201)['id']
    request_url, workflow_url = f'/api/client/projects/{project_id}/request', f'/api/projects/{project_id}/workflow'
    edit = dict(name=f'Resubmit {marker}', location='Makati City', contact_number='0917 555 0101',
                blueprint_availability='later', allocated_budget='120000', service_category='renovation',
                service_scopes=['electrical', 'data'])

    # Not editable until the Admin returns it.
    assert ok(client.get(request_url))['editable'] is False
    assert client.put(request_url, json=edit).status_code == 409
    ok(admin.post(workflow_url, json={'stage': 'returned_to_client', 'note': 'Please confirm the site location.'}))
    shown = ok(client.get(request_url))
    assert (shown['editable'], shown['return_note'], shown['location']) == (True, 'Please confirm the site location.', 'Quezon City')
    assert shown['returned_by_name'] == 'Flow Admin' and shown['returned_at']

    # Editing is for the Client only, and the request must stay complete.
    assert designer.put(request_url, json=edit).status_code == 403
    assert admin.put(request_url, json=edit).status_code == 403
    assert client.put(request_url, json=dict(edit, service_scopes=[])).status_code == 422

    saved = ok(client.put(request_url, json=edit))
    assert (saved['editable'], saved['location'], saved['service_scopes']) == (False, 'Makati City', ['electrical', 'data'])
    assert (saved['return_note'], saved['returned_by_name'], saved['returned_at']) == (None, None, None)
    history_url = f'/api/client/projects/{project_id}/timeline'
    history = ok(client.get(history_url))
    assert [(event['kind'], event['mine'], event['by_name'], event['note']) for event in history] == [
        ('request_sent_again', True, None, None), ('request_returned', False, 'Flow Admin', 'Please confirm the site location.'),
        ('request_sent', True, None, None)]
    assert admin.get(history_url).status_code == designer.get(history_url).status_code == 403
    assert Decimal(str(saved['allocated_budget'])) == Decimal('120000')
    summary = ok(admin.get(workflow_url))
    assert summary['stage'] == 'submitted'
    assert summary['history'][-1]['note'] == 'Client updated the request and sent it again.'
    [row] = [p for p in ok(client.get('/api/client/projects')) if p['id'] == project_id]
    assert (row['workflow_stage'], row['return_note'], row['allowed_layout_types']) == ('submitted', None, ['lighting', 'power', 'data'])
    # Sent again: closed until the Admin returns it once more.
    assert client.put(request_url, json=edit).status_code == 409
    actions = flow['db'].scalars(select(AdminActivity.action).where(
        AdminActivity.target_type == 'project', AdminActivity.target_id == project_id)).all()
    assert 'CLIENT_REQUEST_RESUBMITTED' in actions
