"""T4.1 (panel items S10, S12): the Client approves or rejects what the Admin published.

User decisions, 22 December 2026: the Client decides on the published plan with its BOM and
on each quotation; accepting an early quotation only records it; accepting the final bid
leaves the stage at "Bid finalized" and unlocks "In progress"; after that the accepted bid
stays the agreed price until the Client accepts a newer one. Runs over HTTP inside the
rolled-back verification transaction of ``test_role_flow_http``.
"""
from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.models import User
from app.models.account_security import AdminActivity
from app.models.client_decision import ClientDecision
from app.models.project_quotation import ProjectQuotation
from app.models.project_workflow import ProjectWorkflowEvent
from app.services import client_decision_service, project_workflow_service as workflow
from tests.test_bid_finalization_http import _approved_bom, _completed_visit, bid, finalization_tables  # noqa: F401  (fixtures)
from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)


@pytest.fixture(scope='module', autouse=True)
def decision_table():
    from app.core.database import get_engine
    for model in (ProjectWorkflowEvent, ClientDecision):
        model.__table__.create(get_engine(), checkfirst=True)


@pytest.fixture
def deal(bid):
    """The bid project with a completed visit, waiting for the Client's approval."""
    db, base = bid['db'], bid['base']
    _completed_visit(db, bid['admin_id'], bid['project_id'])
    url = f'{base}/client-decisions'

    def at(stage):
        workflow.record(db, bid['project_id'], stage, db.get(User, bid['admin_id']))
        db.flush()

    def decide(subject_type, subject_id, decision='approved', reason=None, by='client'):
        return bid[by].post(url, json=dict(subject_type=subject_type, subject_id=subject_id, decision=decision, reason=reason))

    def published_bid(area='83.5'):
        final = bid['finalize'](area)
        ok(bid['publish'](final['quotation_id']))
        return final['quotation_id']

    def quotation(**values):
        made = ok(bid['admin'].post(f'{base}/quotations', json=dict(dict(scope_summary='After our talk.', amount='1000', currency='PHP'), **values)), 201)
        ok(bid['publish'](made['id']))
        return made['id']

    at('for_approval')
    return dict(bid, url=url, at=at, decide=decide, published_bid=published_bid, quotation=quotation,
                stage=lambda: ok(bid['admin'].get(f'{base}/workflow'))['stage'],
                bom=lambda: ok(bid['admin'].get(f'{base}/bid-finalizations'))['approved_bom']['publication_id'],
                move=lambda stage: bid['admin'].post(f'{base}/workflow', json={'stage': stage}),
                decisions=lambda by='admin': ok(bid[by].get(url)))


def test_client_approves_the_plan_once_and_the_admin_sees_who_and_when(deal, flow):
    bom = deal['bom']()
    for staff in ('admin', 'designer'):
        assert deal['decide']('publication', bom, by=staff).status_code == 403
    marker = flow['marker'] + 'x'
    ok(deal['admin'].post('/api/admin/accounts', json=account('CLIENT', marker)), 201)
    stranger = flow['browser']()
    sign_in(stranger, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')
    assert stranger.post(deal['url'], json=dict(subject_type='publication', subject_id=bom, decision='approved')).status_code == 404
    assert deal['decide']('publication', bom + 1000).status_code == 409  # not the version the Client sees
    assert deal['decisions']() == [] and deal['stage']() == 'for_approval'

    saved = ok(deal['decide']('publication', bom), 201)
    assert (saved['decision'], saved['reason'], saved['subject_id'], saved['subject_version']) == ('approved', None, bom, bom)
    assert saved['decided_at'] and deal['stage']() == 'client_approved'
    for again in ('approved', 'rejected'):
        assert deal['decide']('publication', bom, again, 'Changed my mind.').status_code == 409

    [listed] = deal['decisions']()
    client_id = deal['db'].scalar(select(ClientDecision.decided_by))
    assert listed['decided_by_name'] == deal['db'].get(User, client_id).display_name
    assert listed['decided_at'] == saved['decided_at'] and listed['outdated'] is False
    assert (listed['amount'], listed['currency']) == ('600.00', 'PHP')
    assert deal['decisions']('designer') == [listed]
    assert deal['client'].get(deal['url']).status_code == 403
    for method in ('put', 'patch', 'delete'):  # immutable
        assert getattr(deal['admin'], method)(deal['url']).status_code == 405
    event = ok(deal['admin'].get(f"{deal['base']}/workflow"))['history'][-1]
    assert event['actor_name'] == listed['decided_by_name']
    assert 'CLIENT_DECISION_RECORDED' in set(deal['db'].scalars(select(AdminActivity.action).where(
        AdminActivity.target_type == 'project', AdminActivity.target_id == deal['project_id'])))


def test_rejecting_needs_a_reason_and_returns_the_plan(deal):
    bom = deal['bom']()
    for reason in (None, '   '):
        assert deal['decide']('publication', bom, 'rejected', reason).status_code == 422
    for subject in ('budget', 'finalization', 'process_terms'):
        assert deal['decide'](subject, bom).status_code == 422
    ok(deal['decide']('publication', bom, 'rejected', '  Move the outlets.  '), 201)
    assert deal['stage']() == 'client_rejected'
    assert deal['decisions']('designer')[0]['reason'] == 'Move the outlets.'


def test_a_replaced_bom_asks_the_client_again(deal, monkeypatch):
    from app.services import approved_bom_publication
    first = deal['bom']()
    ok(deal['decide']('publication', first, 'rejected', 'Too expensive.'), 201)
    republish = lambda: ok(deal['admin'].post(f"{deal['base']}/approved-bom"))
    # Same prices: the same BOM, so the Client's answer stands.
    monkeypatch.setattr(approved_bom_publication, 'publish', lambda db, admin, project_id, **_: approved_bom_publication.latest(db, project_id))
    republish()
    assert deal['stage']() == 'client_rejected'

    def changed(db, admin, project_id, **_):
        _approved_bom(db, admin.id, project_id, total='500.00')
        return approved_bom_publication.latest(db, project_id)
    monkeypatch.setattr(approved_bom_publication, 'publish', changed)
    republish()
    assert deal['stage']() == 'for_approval'
    assert deal['decide']('publication', first).status_code == 409
    ok(deal['decide']('publication', deal['bom']()), 201)
    assert deal['stage']() == 'client_approved'
    assert [(d['decision'], d['outdated']) for d in deal['decisions']()] == [('approved', False), ('rejected', True)]


def test_an_early_quotation_decision_is_recorded_without_moving_the_stage(deal):
    deal['at']('for_quotation')
    ok(deal['decide']('quotation', deal['quotation']()), 201)
    ok(deal['decide']('quotation', deal['quotation'](amount='2000'), 'rejected', 'Too high.'), 201)
    assert deal['stage']() == 'for_quotation'
    newest, accepted = deal['decisions']()
    assert (newest['subject_version'], newest['agreed_price'], accepted['subject_version'], accepted['agreed_price']) == (2, False, 1, True)
    listed = ok(deal['client'].get(f"{deal['mine']}/quotations"))
    assert [(q['decision']['decision'], q['decision']['reason']) for q in listed] == [('rejected', 'Too high.'), ('approved', None)]
    # Accepting an early quotation is not accepting the final bid.
    deal['at']('bid_finalized')
    assert deal['move']('in_progress').status_code == 409


def test_only_the_newest_valid_published_quotation_can_be_decided(deal):
    db = deal['db']
    unpublished = ok(deal['admin'].post(f"{deal['base']}/quotations", json=dict(scope_summary='Draft.', amount='1', currency='PHP')), 201)['id']
    assert deal['decide']('quotation', unpublished).status_code == 404
    old, new = deal['quotation'](), deal['quotation'](valid_until=str(date.today()))
    superseded = deal['decide']('quotation', old)
    assert superseded.status_code == 409 and 'newer' in superseded.text
    db.get(ProjectQuotation, new).valid_until = date.today() - timedelta(days=1)
    db.flush()
    expired = deal['decide']('quotation', new)
    assert expired.status_code == 409 and 'expired' in expired.text

    final = deal['published_bid']()
    _approved_bom(db, deal['admin_id'], deal['project_id'], total='900.00')
    outdated = deal['decide']('quotation', final)
    assert outdated.status_code == 409 and 'earlier' in outdated.text
    assert deal['decisions']() == []


def test_work_starts_only_after_the_client_accepts_the_final_bid(deal):
    ok(deal['decide']('publication', deal['bom']()), 201)
    final = deal['published_bid']()
    refused = deal['move']('in_progress')
    assert refused.status_code == 409 and 'accepted the final bid' in refused.text
    ok(deal['decide']('quotation', final), 201)
    assert deal['stage']() == 'bid_finalized'
    ok(deal['move']('in_progress'))
    assert deal['stage']() == 'in_progress'


def test_a_rejected_final_bid_can_be_finalized_again(deal):
    ok(deal['decide']('publication', deal['bom']()), 201)
    first, waiting = deal['published_bid'](), deal['finalize']('70')['quotation_id']
    ok(deal['decide']('quotation', first, 'rejected', 'Over budget.'), 201)
    assert deal['stage']() == 'client_rejected'
    ok(deal['publish'](waiting))  # finalized before the rejection, published after it
    assert deal['stage']() == 'bid_finalized'
    ok(deal['decide']('quotation', waiting, 'rejected', 'Still over.'), 201)
    assert deal['stage']() == 'client_rejected'
    deal['finalize']('60')
    assert deal['stage']() == 'bid_finalized'


def test_finalizing_does_not_overrule_a_rejected_plan(deal):
    ok(deal['decide']('publication', deal['bom'](), 'rejected', 'Wrong rooms.'), 201)
    deal['published_bid']()
    assert deal['stage']() == 'client_rejected'


def test_the_accepted_bid_stays_agreed_until_a_newer_one_is_accepted(deal):
    ok(deal['decide']('publication', deal['bom']()), 201)
    accepted = deal['published_bid']()
    ok(deal['decide']('quotation', accepted), 201)
    agreed = lambda: [d['subject_id'] for d in deal['decisions']() if d['agreed_price']]
    second = deal['published_bid']('90')
    assert agreed() == [accepted]
    ok(deal['decide']('quotation', second, 'rejected', 'We keep the first price.'), 201)
    assert agreed() == [accepted] and deal['stage']() == 'bid_finalized'
    third = deal['published_bid']('95')
    ok(deal['decide']('quotation', third), 201)
    assert agreed() == [third] and len(deal['decisions']()) == 4
    ok(deal['move']('in_progress'))


def test_a_simultaneous_second_decision_is_refused(deal, monkeypatch):
    """The unique key decides when two requests both pass the check."""
    bom = deal['bom']()
    ok(deal['decide']('publication', bom), 201)
    monkeypatch.setattr(client_decision_service, '_decided', lambda *_: False)
    assert deal['decide']('publication', bom, 'rejected', 'Second tab.').status_code == 409
    assert [d['decision'] for d in deal['decisions']()] == ['approved']


def _states(deal):
    listed = ok(deal['client'].get(f"{deal['mine']}/quotations"))
    return {q['id']: (q['can_decide'], q['closed_reason'], q['agreed_price'], q['final_bid']) for q in listed}


def test_the_client_is_told_which_quotation_can_be_decided(deal):
    """T4.2: the same rules that refuse a decision decide what the Client's cards offer."""
    db = deal['db']
    row = lambda: next(p for p in ok(deal['client'].get('/api/client/projects')) if p['id'] == deal['project_id'])
    early = deal['quotation']()
    assert _states(deal) == {early: (True, None, False, False)} and row()['latest_quotation']['can_decide'] is True
    ok(deal['decide']('quotation', early), 201)
    assert _states(deal) == {early: (False, None, True, False)} and row()['latest_quotation']['can_decide'] is False

    expiring = deal['quotation'](valid_until=str(date.today()))
    db.get(ProjectQuotation, expiring).valid_until = date.today() - timedelta(days=1)
    db.flush()
    state = _states(deal)[expiring]
    assert state[0] is False and 'expired' in state[1]

    final = deal['published_bid']()
    states = _states(deal)
    assert states[final] == (True, None, False, True)
    assert states[expiring][0] is False and 'newer' in states[expiring][1]
    assert states[early] == (False, None, True, False)  # still the agreed price
    _approved_bom(db, deal['admin_id'], deal['project_id'], total='900.00')
    outdated = _states(deal)[final]
    assert outdated[0] is False and outdated[1] == deal['decide']('quotation', final).json()['detail']


def test_the_bid_summary_carries_the_clients_decision_for_the_pdf(deal):
    mine, staff = f"{deal['mine']}/bid-summary", f"{deal['base']}/bid-summary"
    final = deal['published_bid']()
    assert ok(deal['client'].get(mine))['decision'] is None
    ok(deal['decide']('quotation', final, 'rejected', 'Over budget.'), 201)
    for shown in (ok(deal['client'].get(mine)), ok(deal['admin'].get(staff)), ok(deal['designer'].get(staff))):
        assert (shown['decision']['decision'], shown['decision']['reason']) == ('rejected', 'Over budget.')
    deal['finalize']('90')  # a newer, unpublished bid has no decision yet
    assert ok(deal['admin'].get(staff))['decision'] is None
    assert ok(deal['client'].get(mine))['decision']['decision'] == 'rejected'
    # Staff exports of the approved BOM show the plan decision as well.
    bom = f"{deal['base']}/approved-bom"
    assert ok(deal['admin'].get(bom))['decision'] is None
    ok(deal['decide']('publication', deal['bom']()), 201)
    assert ok(deal['designer'].get(bom))['decision']['decision'] == 'approved'
