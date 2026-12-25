"""T3.3 (panel item S13): quotations the Admin writes by hand, before budget or Designer.

Each save is a new version; the Admin publishes a version, and the Client sees published
versions only. Runs over HTTP inside the rolled-back verification transaction of
``test_role_flow_http``.
"""
from datetime import date, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models.account_security import AdminActivity
from app.models.project_quotation import ProjectQuotation
from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)


@pytest.fixture(scope='module', autouse=True)
def quotation_table():
    # Additive table, created on its own connection before any test transaction opens.
    from app.core.database import get_engine
    ProjectQuotation.__table__.create(get_engine(), checkfirst=True)


def _quote(**changes):
    return {'scope_summary': 'Rewire two floors; 24 outlets, 18 lights.', 'amount': '125000.50', 'currency': 'PHP',
            'valid_until': (date.today() + timedelta(days=30)).isoformat(), **changes}


def test_quotations_are_versioned_early_and_shown_to_the_client_once_published(flow):
    marker = flow['marker']
    admin, designer, client, stranger = (flow['browser']() for _ in range(4))
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    designer_id = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker)), 201)['id']
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker + 'x')), 201)
    sign_in(designer, f'designer-{marker}', PASSWORDS['DESIGNER'], 'DESIGNER')
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')
    sign_in(stranger, f'client-{marker}x', PASSWORDS['CLIENT'], 'CLIENT')
    # No Designer and no estimate yet: the quotation comes first (S13).
    project_id = ok(client.post('/api/client/projects', json=dict(
        name=f'Quotation {marker}', location='Quezon City', contact_number='0917 555 0101',
        blueprint_availability='later', allocated_budget='90000', service_category='renovation',
        service_scopes=['electrical'], request_id=str(uuid4()))), 201)['id']
    ok(admin.post(f'/api/projects/{project_id}/workflow', json={'stage': 'for_validation'}))
    staff = f'/api/projects/{project_id}/quotations'
    mine = f'/api/client/projects/{project_id}/quotations'

    # Validation: a positive amount, a summary, a currency code, a validity date from today on.
    for bad in (_quote(amount='0'), _quote(scope_summary='   '), _quote(currency='peso'),
                _quote(valid_until=(date.today() - timedelta(days=1)).isoformat())):
        assert admin.post(staff, json=bad).status_code == 422
    first = ok(admin.post(staff, json=_quote()), 201)
    assert (first['version'], first['amount'], first['currency'], first['source'], first['published_at']) == (1, '125000.50', 'PHP', 'manual', None)
    assert ok(client.get(mine)) == []  # unpublished versions stay with VED

    # Only the Admin writes; the assigned Designer reads; Clients never see staff routes.
    assert client.get(staff).status_code == 403 and client.post(staff, json=_quote()).status_code == 403
    assert designer.get(staff).status_code == 404  # not assigned yet
    ok(admin.post(f"{staff}/{first['id']}/publish"))
    assert admin.post(f"{staff}/{first['id']}/publish").status_code == 409  # already published
    workflow = ok(admin.get(f'/api/projects/{project_id}/workflow'))
    assert workflow['stage'] == 'for_quotation' and workflow['history'][-1]['note'] == 'Quotation version 1 published.'

    # An edit is a new version; the published one is unchanged.
    second = ok(admin.post(staff, json=_quote(amount='118000', scope_summary='Rewire two floors; LED fixtures.')), 201)
    assert second['version'] == 2 and second['published_at'] is None
    ok(admin.put(f'/api/projects/{project_id}/assignment', json={
        'client_id': client_id, 'designer_id': designer_id, 'blueprint_availability': 'later'}))
    assert designer.post(staff, json=_quote()).status_code == 403
    assert [q['version'] for q in ok(designer.get(staff))] == [2, 1]

    # The Client sees published versions only, newest first, and only on their own project.
    [shown] = ok(client.get(mine))
    assert (shown['version'], shown['amount'], shown['scope_summary']) == (1, '125000.50', first['scope_summary'])
    assert stranger.get(mine).status_code == 404 and admin.get(mine).status_code == 403
    [row] = [p for p in ok(client.get('/api/client/projects')) if p['id'] == project_id]
    assert row['latest_quotation']['version'] == 1
    ok(admin.post(f"{staff}/{second['id']}/publish"))
    assert [q['version'] for q in ok(client.get(mine))] == [2, 1]
    [row] = [p for p in ok(client.get('/api/client/projects')) if p['id'] == project_id]
    assert (row['latest_quotation']['version'], row['latest_quotation']['amount']) == (2, '118000.00')
    # The Client's history lists published versions only, with the amounts they were shown.
    sent = [event for event in ok(client.get(f'/api/client/projects/{project_id}/timeline')) if event['kind'] == 'quotation_sent']
    assert sorted((event['version'], event['amount'], event['currency'], event['final_bid']) for event in sent) == [
        (1, '125000.50', 'PHP', False), (2, '118000.00', 'PHP', False)]

    # An expired version can't be published.
    third = ok(admin.post(staff, json=_quote()), 201)
    flow['db'].get(ProjectQuotation, third['id']).valid_until = date.today() - timedelta(days=1)
    flow['db'].flush()
    assert admin.post(f"{staff}/{third['id']}/publish").status_code == 422
    assert admin.post(f'{staff}/999999999/publish').status_code == 404

    actions = set(flow['db'].scalars(select(AdminActivity.action).where(
        AdminActivity.target_type == 'project', AdminActivity.target_id == project_id)))
    assert {'QUOTATION_CREATED', 'QUOTATION_PUBLISHED'} <= actions
