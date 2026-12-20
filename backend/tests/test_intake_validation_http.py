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

    # The Client sends the file; the checklist is complete and Validate succeeds.
    ok(client.post(f'/api/client/projects/{project_id}/floor-plans', data={'request_id': str(uuid4()), 'layout_types': ['lighting']},
                   files={'file': ('ground.png', _png(), 'image/png')}), 201)
    validated = ok(admin.post(url, json={'stage': 'for_validation'}))
    assert (validated['stage'], validated['label']) == ('for_validation', 'Validated')
    assert all(item['complete'] for item in validated['checklist'])
    [row] = [p for p in ok(client.get('/api/client/projects')) if p['id'] == project_id]
    assert row['return_note'] is None

    actions = flow['db'].scalars(select(AdminActivity.action).where(
        AdminActivity.target_type == 'project', AdminActivity.target_id == project_id)).all()
    assert {'REQUEST_RETURNED', 'REQUEST_VALIDATED'} <= set(actions)
