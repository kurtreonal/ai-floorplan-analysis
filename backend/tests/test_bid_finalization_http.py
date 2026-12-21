"""T3.4a (panel items S22-S24): the Admin finalizes the bid from the approved BOM.

Bid order (owner answers Q4, Q7): materials + add-on % of materials + labor rate x floor
area, then markup % on that subtotal. The rates in use are captured, so later settings
changes never alter a finalization, and the grand total is saved as a new, unpublished
quotation version (T3.3 decision). Runs over HTTP inside the rolled-back verification
transaction of ``test_role_flow_http``.
"""
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import User
from app.models.account_security import AdminActivity
from app.models.client_workflow import DraftBomPublication, LocalCredential
from app.models.project_bid_finalization import ProjectBidFinalization
from app.models.project_quotation import ProjectQuotation
from app.services import project_workflow_service as workflow
from app.services.approved_bom_publication import ACTION
from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)


@pytest.fixture(scope='module', autouse=True)
def finalization_tables():
    # Additive tables, created on their own connection before any test transaction opens.
    from app.core.database import get_engine
    for model in (ProjectQuotation, ProjectBidFinalization):
        model.__table__.create(get_engine(), checkfirst=True)


def _approved_bom(db, admin_id, project_id, *, total='600.00', currency='PHP', incomplete=False):
    """Store an Admin-approved BOM the way approved_bom_publication.publish does."""
    activity = AdminActivity(actor_id=admin_id, action=ACTION, target_type='project', target_id=project_id,
                             summary='Published the approved project BOM.')
    db.add(activity)
    db.flush()
    estimate = {'kind': 'approved_bom', 'items': [], 'totals': {currency or 'PHP': total}, 'currency': currency,
                'total': total if currency else None, 'incomplete': incomplete, 'estimated': False}
    db.add(DraftBomPublication(admin_activity_id=activity.id, project_id=project_id, document=dict(
        project_id=project_id, publication_id=activity.id, published_at='2026-12-21T09:00:00', plans=[], estimate=estimate)))
    db.flush()
    return activity.id


def _rates(admin, **values):
    defaults = ok(admin.get('/api/application-defaults'))
    ok(admin.put('/api/admin/application-defaults', json={**defaults['settings'], **values, 'expected_revision': defaults['revision']}))


def test_finalizing_captures_rates_and_adds_a_quotation_version(flow):
    marker, db = flow['marker'], flow['db']
    admin, designer, client = (flow['browser']() for _ in range(3))
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    designer_id = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker)), 201)['id']
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    sign_in(designer, f'designer-{marker}', PASSWORDS['DESIGNER'], 'DESIGNER')
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')
    project_id = ok(client.post('/api/client/projects', json=dict(
        name=f'Final bid {marker}', location='Quezon City', contact_number='0917 555 0101',
        blueprint_availability='later', allocated_budget='90000', service_category='renovation',
        service_scopes=['electrical'], request_id=str(uuid4()))), 201)['id']
    ok(admin.put(f'/api/projects/{project_id}/assignment', json={
        'client_id': client_id, 'designer_id': designer_id, 'blueprint_availability': 'later'}))
    admin_id = db.scalar(select(LocalCredential.user_id).where(LocalCredential.username == flow['admin_username']))
    url = f'/api/projects/{project_id}/bid-finalizations'
    body = {'floor_area_square_meters': '80.5'}

    # Admin only.
    for other in (designer, client):
        assert other.get(url).status_code == 403 and other.post(url, json=body).status_code == 403

    # No approved BOM yet: 422.
    state = ok(admin.get(url))
    assert state['approved_bom'] is None and state['finalizations'] == []
    assert admin.post(url, json=body).status_code == 422

    # An incomplete approved BOM is refused and says what is missing (user decision 21 Dec).
    _approved_bom(db, admin_id, project_id, incomplete=True)
    refused = admin.post(url, json=body)
    assert refused.status_code == 422 and 'unpriced or unmeasured' in refused.text

    # A complete BOM, but rates not set: 422 naming them; never an assumed rate.
    publication_id = _approved_bom(db, admin_id, project_id)
    _rates(admin, labor_rate_per_square_meter=None, extra_charge_percent=None, markup_percent=None)
    missing = admin.post(url, json=body)
    assert missing.status_code == 422 and 'labor rate' in missing.text and 'markup' in missing.text
    _rates(admin, labor_rate_per_square_meter='450.50', extra_charge_percent='5', markup_percent='12.5')
    assert admin.post(url, json={'floor_area_square_meters': '0'}).status_code == 422

    # The project has reached Client approval, so finalizing moves it to "Bid finalized".
    workflow.record(db, project_id, 'client_approved', db.get(User, admin_id))
    db.flush()
    first = ok(admin.post(url, json=body), 201)
    # 600 + 5% (30) + 450.50 x 80.5 (36,265.25) = 36,895.25; markup 12.5% = 4,611.91.
    assert {key: first[key] for key in ('publication_id', 'currency', 'material_total', 'extra_charge_percent',
            'extra_charge_amount', 'labor_rate', 'labor_basis', 'floor_area_square_meters', 'labor_amount',
            'subtotal', 'markup_percent', 'markup_amount', 'grand_total')} == {
        'publication_id': publication_id, 'currency': 'PHP', 'material_total': '600.00', 'extra_charge_percent': '5.00',
        'extra_charge_amount': '30.00', 'labor_rate': '450.50', 'labor_basis': 'per_square_meter',
        'floor_area_square_meters': '80.50', 'labor_amount': '36265.25', 'subtotal': '36895.25',
        'markup_percent': '12.50', 'markup_amount': '4611.91', 'grand_total': '41507.16'}
    assert ok(admin.get(f'/api/projects/{project_id}/workflow'))['stage'] == 'bid_finalized'

    # The grand total is a new quotation version, unpublished until the Admin publishes it.
    quotation = db.get(ProjectQuotation, first['quotation_id'])
    assert (quotation.source, str(quotation.amount), quotation.currency, quotation.published_at) == ('bid_finalization', '41507.16', 'PHP', None)
    assert ok(client.get(f'/api/client/projects/{project_id}/quotations')) == []

    # Later rate changes never alter a past finalization; finalizing again adds a new one.
    _rates(admin, labor_rate_per_square_meter='500', extra_charge_percent='5', markup_percent='12.5')
    second = ok(admin.post(url, json=body), 201)
    assert second['grand_total'] != first['grand_total']
    listed = ok(admin.get(url))
    assert [f['id'] for f in listed['finalizations']] == [second['id'], first['id']]
    assert listed['finalizations'][1] == first
    assert listed['approved_bom']['publication_id'] == publication_id
    assert [q['version'] for q in ok(admin.get(f'/api/projects/{project_id}/quotations'))] == [2, 1]

    # A BOM in several currencies has no single material total.
    _approved_bom(db, admin_id, project_id, currency=None)
    assert admin.post(url, json=body).status_code == 422

    assert 'BID_FINALIZED' in set(db.scalars(select(AdminActivity.action).where(
        AdminActivity.target_type == 'project', AdminActivity.target_id == project_id)))


AMOUNTS_ONLY = {'kind', 'binding', 'currency', 'material_total', 'extra_charge_amount', 'labor_amount',
                'markup_amount', 'grand_total', 'finalized_at'}


def test_bid_summary_shows_rates_to_the_admin_and_amounts_to_others(flow):
    """T3.4b: a non-binding preview before finalizing (Admin only); afterwards the Admin sees
    the rates, the Designer the amounts, and the Client the amounts once the quote is published
    (user decision, 22 December 2026: labor rate, floor area and percentages stay Admin-only)."""
    marker, db = flow['marker'], flow['db']
    admin, designer, client = (flow['browser']() for _ in range(3))
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    designer_id = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker)), 201)['id']
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    sign_in(designer, f'designer-{marker}', PASSWORDS['DESIGNER'], 'DESIGNER')
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')
    project_id = ok(client.post('/api/client/projects', json=dict(
        name=f'Bid summary {marker}', location='Quezon City', contact_number='0917 555 0101',
        blueprint_availability='later', allocated_budget='90000', service_category='renovation',
        service_scopes=['electrical'], request_id=str(uuid4()))), 201)['id']
    ok(admin.put(f'/api/projects/{project_id}/assignment', json={
        'client_id': client_id, 'designer_id': designer_id, 'blueprint_availability': 'later'}))
    admin_id = db.scalar(select(LocalCredential.user_id).where(LocalCredential.username == flow['admin_username']))
    staff, mine = f'/api/projects/{project_id}/bid-summary', f'/api/client/projects/{project_id}/bid-summary'
    _rates(admin, labor_rate_per_square_meter='450.50', extra_charge_percent='5', markup_percent='12.5')

    # Before finalizing: a labelled, non-binding preview of the rates, for the Admin only.
    assert ok(admin.get(staff)) == {'kind': 'preview', 'binding': False, 'labor_rate_per_square_meter': '450.50',
                                    'extra_charge_percent': '5.00', 'markup_percent': '12.50'}
    assert ok(designer.get(staff)) is None and ok(client.get(mine)) is None
    assert client.get(staff).status_code == 403 and designer.get(mine).status_code == 403

    _approved_bom(db, admin_id, project_id)
    final = ok(admin.post(f'/api/projects/{project_id}/bid-finalizations', json={'floor_area_square_meters': '80.5'}), 201)
    full = ok(admin.get(staff))
    assert (full['kind'], full['binding'], full['labor_rate'], full['floor_area_square_meters'], full['grand_total']) == (
        'finalized', True, '450.50', '80.50', '41507.16')
    amounts = ok(designer.get(staff))
    assert set(amounts) == AMOUNTS_ONLY and amounts['labor_amount'] == '36265.25' and amounts['markup_amount'] == '4611.91'
    assert ok(client.get(mine)) is None  # its quotation version is not published yet
    ok(admin.post(f"/api/projects/{project_id}/quotations/{final['quotation_id']}/publish"))
    assert ok(client.get(mine)) == amounts
