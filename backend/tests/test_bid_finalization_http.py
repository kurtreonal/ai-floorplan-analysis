"""T3.4a (panel items S22-S24): the Admin finalizes the bid from the approved BOM.

Bid order (owner answers Q4, Q7): materials + add-on % of materials + labor rate x floor
area, then markup % on that subtotal. The rates in use are captured, so later settings
changes never alter a finalization, and the grand total is saved as a new, unpublished
quotation version (T3.3 decision). Runs over HTTP inside the rolled-back verification
transaction of ``test_role_flow_http``.
"""
from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import User
from app.models.account_security import AdminActivity
from app.models.client_workflow import DraftBomPublication, LocalCredential
from app.models.project_bid_finalization import ProjectBidFinalization
from app.models.project_quotation import ProjectQuotation
from app.models.site_visit import SiteVisit
from app.services import project_workflow_service as workflow
from app.services.approved_bom_publication import ACTION
from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)


@pytest.fixture(scope='module', autouse=True)
def finalization_tables():
    # Additive tables, created on their own connection before any test transaction opens.
    from app.core.database import get_engine
    for model in (ProjectQuotation, ProjectBidFinalization, SiteVisit):
        model.__table__.create(get_engine(), checkfirst=True)


def _approved_bom(db, admin_id, project_id, *, total='600.00', currency='PHP', incomplete=False, plans=()):
    """Store an Admin-approved BOM the way approved_bom_publication.publish does."""
    activity = AdminActivity(actor_id=admin_id, action=ACTION, target_type='project', target_id=project_id,
                             summary='Published the approved project BOM.')
    db.add(activity)
    db.flush()
    estimate = {'kind': 'approved_bom', 'items': [], 'totals': {currency or 'PHP': total}, 'currency': currency,
                'total': total if currency else None, 'incomplete': incomplete, 'estimated': False}
    db.add(DraftBomPublication(admin_activity_id=activity.id, project_id=project_id, document=dict(
        project_id=project_id, publication_id=activity.id, published_at='2026-12-21T09:00:00', plans=list(plans), estimate=estimate)))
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
                'markup_amount', 'grand_total', 'finalized_at', 'decision'}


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
    _completed_visit(db, admin_id, project_id)
    ok(admin.post(f"/api/projects/{project_id}/quotations/{final['quotation_id']}/publish"))
    assert ok(client.get(mine)) == amounts


def _completed_visit(db, admin_id, project_id):
    start = datetime.now() - timedelta(days=1)
    db.add(SiteVisit(project_id=project_id, scheduled_start=start, scheduled_end=start + timedelta(hours=1),
                     status='completed', scheduled_by=admin_id))
    db.flush()


@pytest.fixture
def bid(flow):
    """A project with an approved BOM and distinctive rates; ``finalize`` and ``publish`` act as the Admin."""
    marker, db = flow['marker'], flow['db']
    admin, designer, client = (flow['browser']() for _ in range(3))
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    designer_id = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker)), 201)['id']
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    sign_in(designer, f'designer-{marker}', PASSWORDS['DESIGNER'], 'DESIGNER')
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')
    project_id = ok(client.post('/api/client/projects', json=dict(
        name=f'Bid fixes {marker}', location='Quezon City', contact_number='0917 555 0101',
        blueprint_availability='later', allocated_budget='90000', service_category='renovation',
        service_scopes=['electrical'], request_id=str(uuid4()))), 201)['id']
    ok(admin.put(f'/api/projects/{project_id}/assignment', json={
        'client_id': client_id, 'designer_id': designer_id, 'blueprint_availability': 'later'}))
    admin_id = db.scalar(select(LocalCredential.user_id).where(LocalCredential.username == flow['admin_username']))
    _rates(admin, labor_rate_per_square_meter='437.25', extra_charge_percent='7.35', markup_percent='13.65',
           require_site_visit_before_publication=True)
    _approved_bom(db, admin_id, project_id)
    base = f'/api/projects/{project_id}'
    return dict(db=db, admin=admin, designer=designer, client=client, admin_id=admin_id, project_id=project_id, base=base,
                mine=f'/api/client/projects/{project_id}',
                finalize=lambda area='83.5': ok(admin.post(f'{base}/bid-finalizations', json={'floor_area_square_meters': area}), 201),
                publish=lambda quotation_id: admin.post(f'{base}/quotations/{quotation_id}/publish'))


def test_final_bid_quotation_text_never_carries_the_rates(bid):
    """The rates, floor area and percentages stay Admin-only (user decision, 22 December 2026)."""
    db, project_id = bid['db'], bid['project_id']
    _completed_visit(db, bid['admin_id'], project_id)
    final = bid['finalize']()
    ok(bid['publish'](final['quotation_id']))
    # A version saved before this fix holds the rates in its stored text; saved versions are never rewritten.
    old_text = ('Final bid from the approved BOM: materials PHP 600.00; extra charges 7.35% (PHP 44.10); '
                'labor 83.50 m² × PHP 437.25 (PHP 36,510.38); markup 13.65% (PHP 5,071.58).')
    old = ProjectQuotation(project_id=project_id, version=2, scope_summary=old_text, amount=final['grand_total'], currency='PHP',
                           source='bid_finalization', created_by=bid['admin_id'], published_at=datetime.now(), published_by=bid['admin_id'])
    db.add(old)
    db.flush()

    listed = next(p for p in ok(bid['client'].get('/api/client/projects')) if p['id'] == project_id)
    client_copies = ok(bid['client'].get(f"{bid['mine']}/quotations"))
    designer_copies = ok(bid['designer'].get(f"{bid['base']}/quotations"))
    assert [q['version'] for q in client_copies] == [q['version'] for q in designer_copies] == [2, 1]
    for quotation in [listed['latest_quotation'], *client_copies, *designer_copies]:
        assert quotation['scope_summary'].startswith('Final bid from the approved BOM')
        assert not [secret for secret in ('437.25', '83.5', '7.35', '13.65', '%', 'm²') if secret in quotation['scope_summary']]
    # The Admin's copy is safe too, because "Start new version from this" copies it into a new version.
    assert '%' not in ok(bid['admin'].get(f"{bid['base']}/quotations"))[0]['scope_summary']
    db.refresh(old)
    assert old.scope_summary == old_text


def test_final_bid_waits_for_the_site_visit_but_manual_quotations_do_not(bid):
    final = bid['finalize']()  # finalizing stays internal, so it is not gated
    refused = bid['publish'](final['quotation_id'])
    assert refused.status_code == 409 and 'site visit' in refused.text and 'final bid' in refused.text
    assert 'can still be published' not in refused.text
    assert ok(bid['client'].get(f"{bid['mine']}/quotations")) == []

    manual = ok(bid['admin'].post(f"{bid['base']}/quotations", json=dict(scope_summary='After our talk.', amount='1000', currency='PHP')), 201)
    ok(bid['publish'](manual['id']))  # user decision, 21 December 2026: quotations aren't gated

    _completed_visit(bid['db'], bid['admin_id'], bid['project_id'])
    ok(bid['publish'](final['quotation_id']))


def test_final_bid_publishes_without_a_visit_when_the_gate_is_off(bid):
    _rates(bid['admin'], require_site_visit_before_publication=False)
    ok(bid['publish'](bid['finalize']()['quotation_id']))


def test_a_newer_approved_bom_makes_the_final_bid_outdated(bid):
    db, base = bid['db'], bid['base']
    _completed_visit(db, bid['admin_id'], bid['project_id'])
    shown, unpublished = bid['finalize'](), bid['finalize']('90')
    ok(bid['publish'](shown['quotation_id']))

    _approved_bom(db, bid['admin_id'], bid['project_id'], total='900.00')
    # Nobody sees a final total that no longer matches the approved BOM beside it.
    assert ok(bid['client'].get(f"{bid['mine']}/bid-summary")) is None
    assert ok(bid['designer'].get(f'{base}/bid-summary')) is None
    preview = ok(bid['admin'].get(f'{base}/bid-summary'))
    assert (preview['kind'], preview['binding'], preview['outdated']) == ('preview', False, True)
    state = ok(bid['admin'].get(f'{base}/bid-finalizations'))
    assert state['current_finalization_id'] is None and len(state['finalizations']) == 2  # history stays
    refused = bid['publish'](unpublished['quotation_id'])
    assert refused.status_code == 409 and 'earlier approved BOM' in refused.text

    again = bid['finalize']()
    assert ok(bid['admin'].get(f'{base}/bid-finalizations'))['current_finalization_id'] == again['id']
    assert ok(bid['designer'].get(f'{base}/bid-summary'))['material_total'] == '900.00'
    assert ok(bid['client'].get(f"{bid['mine']}/bid-summary")) is None  # until its version is published
    ok(bid['publish'](again['quotation_id']))
    assert ok(bid['client'].get(f"{bid['mine']}/bid-summary"))['grand_total'] == again['grand_total']

    # A BOM whose plan is no longer approved is withdrawn from the Client, and the bid goes with it.
    _approved_bom(db, bid['admin_id'], bid['project_id'], plans=[{'review_id': 0}])
    assert ok(bid['client'].get(f"{bid['mine']}/bid-summary")) is None
    assert ok(bid['admin'].get(f'{base}/bid-finalizations'))['current_finalization_id'] is None


def test_the_client_keeps_the_published_bid_while_a_newer_one_is_unpublished(bid):
    _completed_visit(bid['db'], bid['admin_id'], bid['project_id'])
    first = bid['finalize']()
    ok(bid['publish'](first['quotation_id']))
    second = bid['finalize']('90')
    client = lambda: ok(bid['client'].get(f"{bid['mine']}/bid-summary"))
    assert client()['grand_total'] == first['grand_total']
    assert ok(bid['designer'].get(f"{bid['base']}/bid-summary"))['grand_total'] == second['grand_total']
    ok(bid['publish'](second['quotation_id']))
    assert client()['grand_total'] == second['grand_total']
