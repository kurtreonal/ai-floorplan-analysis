"""T2.2 (panel items S7, S12): the Client agrees to the current process and terms before a request.

Runs over HTTP inside the rolled-back verification transaction of ``test_role_flow_http``.
"""
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.database import get_engine
from app.models.account_security import AdminActivity
from app.models.client_decision import ClientDecision
from app.models.process_terms import ProcessTerms
from app.models.project_quotation import ProjectQuotation
from app.services import client_decision_service, project_workflow_service as workflow
from app.services.quotation_service import BID_SOURCE
from app.models import User
from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)

TERMS = '/api/admin/process-terms'


@pytest.fixture(scope='module', autouse=True)
def terms_tables():
    for model in (ClientDecision, ProcessTerms, ProjectQuotation):
        model.__table__.create(get_engine(), checkfirst=True)


@pytest.fixture
def people(flow):  # noqa: F811
    marker = flow['marker']
    admin, client, designer = flow['browser'](), flow['browser'](), flow['browser']()
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    for role, http in (('CLIENT', client), ('DESIGNER', designer)):
        ok(admin.post('/api/admin/accounts', json=account(role, marker)), 201)
        sign_in(http, f'{role.lower()}-{marker}', PASSWORDS[role], role)
    fields = dict(name=f'Terms {marker}', location='Quezon City', contact_number='0917 555 0101', blueprint_availability='later',
                  allocated_budget='90000', service_category='renovation', service_scopes=['electrical'])
    return dict(admin=admin, client=client, designer=designer, db=flow['db'], fields=fields,
                request=lambda version=None, **extra: client.post('/api/client/projects', json={
                    **fields, 'request_id': str(uuid4()), **({'terms_version': version} if version else {}), **extra}),
                save=lambda body, expected: admin.post(TERMS, json={'body': body, 'expected_version': expected}))


def agreements(people, project_id):
    return [(row['subject_version'], row['terms_body']) for row in ok(people['admin'].get(f'/api/projects/{project_id}/client-decisions'))
            if row['subject_type'] == 'process_terms']


def refused(response):
    assert response.status_code == 409, response.text
    return response.json()['detail']['error']


def test_a_request_needs_the_current_terms_version(people):
    admin, client, db = people['admin'], people['client'], people['db']
    # Nothing saved yet: requests go through and there is nothing to agree to.
    assert ok(client.get('/api/client/process-terms')) == {'version': None, 'body': None}
    before = ok(people['request'](), 201)['id']
    assert agreements(people, before) == []

    ok(people['save']('First text.', 0), 201)
    assert ok(client.get('/api/client/process-terms')) == {'version': 1, 'body': 'First text.'}
    assert refused(people['request']())['code'] == 'TERMS_NOT_AGREED'
    assert len(ok(client.get('/api/client/projects'))) == 1  # the refused request created nothing
    key = str(uuid4())
    first = ok(people['request'](1, request_id=key), 201)['id']
    assert agreements(people, first) == [(1, 'First text.')]
    [row] = ok(admin.get(f'/api/projects/{first}/client-decisions'))
    assert (row['decision'], row['decided_by_name'], row['outdated'], row['agreed_price']) == ('approved', 'Flow Client', False, False)
    assert row['decided_at']
    assert ok(admin.get(f'/api/projects/{first}/workflow'))['stage'] == 'submitted'

    # A new version is needed at once; the text agreed to earlier stays readable.
    ok(people['save']('Second text.', 1), 201)
    stale = refused(people['request'](1))
    assert (stale['code'], stale['details']) == ('TERMS_NOT_AGREED', {'version': 2}) and 'updated' in stale['message']
    second = ok(people['request'](2), 201)['id']
    assert agreements(people, second) == [(2, 'Second text.')] and agreements(people, first) == [(1, 'First text.')]
    # Retrying a request that was already received returns it, even after the text changed.
    assert ok(people['request'](1, request_id=key), 201)['id'] == first
    assert agreements(people, first) == [(1, 'First text.')]

    # The agreement is not an approve-or-reject subject.
    assert client.post(f'/api/projects/{first}/client-decisions', json=dict(
        subject_type='process_terms', subject_id=1, decision='rejected', reason='No.')).status_code == 422
    actions = set(db.scalars(select(AdminActivity.action).where(AdminActivity.target_id == first, AdminActivity.target_type == 'project')))
    assert 'CLIENT_TERMS_AGREED' in actions


def test_a_returned_request_needs_agreement_only_when_the_text_changed(people):
    admin, client = people['admin'], people['client']
    ok(people['save']('First text.', 0), 201)
    project_id = ok(people['request'](1), 201)['id']
    url, stage = f'/api/client/projects/{project_id}/request', f'/api/projects/{project_id}/workflow'

    def send_back():
        ok(admin.post(stage, json={'stage': 'returned_to_client', 'note': 'Please check the location.'}))

    assert ok(client.get(url))['terms_to_agree'] is None  # not open for editing
    send_back()
    assert ok(client.get(url))['terms_to_agree'] is None
    ok(client.put(url, json=people['fields']))
    send_back()
    ok(people['save']('Second text.', 1), 201)
    assert ok(client.get(url))['terms_to_agree'] == {'version': 2, 'body': 'Second text.'}
    assert refused(client.put(url, json=people['fields']))['code'] == 'TERMS_NOT_AGREED'
    assert ok(admin.get(stage))['stage'] == 'returned_to_client'
    ok(client.put(url, json={**people['fields'], 'terms_version': 2}))
    assert agreements(people, project_id) == [(2, 'Second text.'), (1, 'First text.')]
    assert ok(admin.get(stage))['stage'] == 'submitted'


def test_only_an_admin_writes_the_text_and_versions_are_kept(people):
    admin, client, designer = people['admin'], people['client'], people['designer']
    start = ok(admin.get(TERMS))
    assert start['writable'] is True and start['versions'] == [] and 'VED' in start['draft']
    for http in (client, designer):
        assert http.get(TERMS).status_code == 403
        assert http.post(TERMS, json={'body': 'Mine.', 'expected_version': 0}).status_code == 403
    assert people['save']('   ', 0).status_code == 422
    ok(people['save']('First text.', 0), 201)
    assert people['save']('Other text.', 0).status_code == 409  # someone else saved first
    assert people['save']('First text.', 1).status_code == 422  # nothing changed
    saved = ok(people['save']('Second text.', 1), 201)
    assert [(v['version'], v['body'], v['created_by_name']) for v in saved['versions']] == [
        (2, 'Second text.', 'Flow Admin'), (1, 'First text.', 'Flow Admin')]


def test_a_later_agreement_does_not_hide_a_rejected_final_bid(people):
    """bid_reoffered looks at the newest decision; an agreement to the terms is not one of those."""
    db = people['db']
    ok(people['save']('First text.', 0), 201)
    project_id = ok(people['request'](1), 201)['id']
    client_id, terms = db.scalar(select(ClientDecision.decided_by).where(ClientDecision.project_id == project_id)), db.scalar(select(ProcessTerms))
    admin = db.get(User, terms.created_by)
    bid = ProjectQuotation(project_id=project_id, version=1, scope_summary='Bid.', amount=100, currency='PHP', source=BID_SOURCE, created_by=admin.id)
    db.add(bid); db.flush()
    db.add(ClientDecision(project_id=project_id, subject_type='quotation', subject_id=bid.id, subject_version=1,
                          decision='rejected', reason='Too high.', decided_by=client_id)); db.flush()
    db.add(ClientDecision(project_id=project_id, subject_type='process_terms', subject_id=terms.id, subject_version=2,
                          decision='approved', decided_by=client_id)); db.flush()
    workflow.record(db, project_id, 'client_rejected', admin, 'Synthetic.')
    client_decision_service.bid_reoffered(db, project_id, admin, 'New bid.')
    assert workflow.current_stage(db, project_id) == 'bid_finalized'
