"""Client decisions on what the Admin published (panel items S10, S12; ticket T4.1).

User decisions, 22 December 2026. The Client decides on two things: the approved plan with
its BOM, and each quotation, including the final bid. A decision is final for that version;
a newer version gets its own. The agreement to the process and terms (T2.2) is a third
subject, recorded with the request in process_terms_service and never accepted here.
Only the plan and the final bid can move the workflow stage:
accepting an early, hand-written quotation is recorded only, and accepting the final bid
leaves the stage at "Bid finalized" for the Admin to start the job. An accepted quotation
stays the agreed price until the Client accepts a newer one.
"""
from datetime import date

from fastapi import HTTPException
from sqlalchemy import inspect, select
from sqlalchemy.exc import IntegrityError

from app.models import User
from app.models.client_decision import ClientDecision
from app.models.process_terms import ProcessTerms
from app.models.project_quotation import ProjectQuotation
from app.services import project_workflow_service as workflow
from app.services.activity_log import record
from app.services.process_terms_service import SUBJECT as PROCESS_TERMS
from app.services.quotation_service import BID_SOURCE

PUBLICATION, QUOTATION = 'publication', 'quotation'
APPROVED, REJECTED = 'approved', 'rejected'


def _table_ready(db):
    """client_decisions is additive (python -m app.core.schema); older databases may lack it."""
    key = ('table', ClientDecision.__tablename__)
    if key not in db.info:
        db.info[key] = inspect(db.connection()).has_table(ClientDecision.__tablename__)
    return db.info[key]


def client_response(row):
    return {'decision': row.decision, 'reason': row.reason,
            'decided_at': row.decided_at.isoformat() if row.decided_at else None}


def by_subject(db, subject_type, subject_ids):
    """{subject_id: decision} for the Client's own copy of published versions."""
    if not subject_ids or not _table_ready(db):
        return {}
    rows = db.scalars(select(ClientDecision).where(ClientDecision.subject_type == subject_type,
                                                   ClientDecision.subject_id.in_(subject_ids)))
    return {row.subject_id: client_response(row) for row in rows}


def plan_decision(db, document):
    """The Client's decision on this approved BOM, or None."""
    publication_id = (document or {}).get('publication_id')
    return by_subject(db, PUBLICATION, [publication_id]).get(publication_id) if publication_id else None


def plan_can_decide(db, document):
    return bool(document) and _table_ready(db) and plan_decision(db, document) is None


def _shown_publication(db, project_id):
    """The approved BOM the Client sees now, or None (as client_publication chooses it)."""
    from app.models.client_workflow import ProjectPublication
    from app.services.approved_bom_publication import latest
    from app.services.draft_approval_service import returned_after
    document = latest(db, project_id, verify_approvals=True)
    if not document:
        return None
    formal = db.scalar(select(ProjectPublication).where(ProjectPublication.project_id == project_id)
                       .order_by(ProjectPublication.id.desc()).limit(1))
    if formal and formal.id > document.get('after_formal_publication_id', 0) \
            and not returned_after(db, project_id, formal.approved_at):
        return None  # an older published snapshot is still what the Client sees
    return document


def _decided(db, project_id, subject_type, subject_id):
    return db.scalar(select(ClientDecision.id).where(
        ClientDecision.project_id == project_id, ClientDecision.subject_type == subject_type,
        ClientDecision.subject_id == subject_id)) is not None


def _closed_reason(db, project_id, quotation, newest_id):
    """Why an undecided published quotation can't be decided now, in words for the Client, or None."""
    if quotation.id != newest_id:
        return 'VED has published a newer quotation. Decide on that version.'
    if quotation.valid_until is not None and quotation.valid_until < date.today():
        return 'This quotation has expired. Ask VED for a new version.'
    if quotation.source == BID_SOURCE:
        from app.services.bid_finalization_service import is_current
        if not is_current(db, project_id, quotation.id):
            return ('This final bid was made from an earlier version of the approved plan and costs. '
                    'VED needs to publish an updated bid.')
    return None


def quotation_states(db, quotations, newest_ids):
    """{quotation_id: decision fields} for the Client's cards (T4.2), by the rules decide() enforces."""
    ready = _table_ready(db)
    decided = by_subject(db, QUOTATION, [q.id for q in quotations])
    agreed = {}
    for project_id in {q.project_id for q in quotations if (decided.get(q.id) or {}).get('decision') == APPROVED}:
        agreed[project_id] = next((q.id for q in _accepted_quotations(db, project_id)), None)
    states = {}
    for q in quotations:
        decision = decided.get(q.id)
        closed = None if decision or not ready else _closed_reason(
            db, q.project_id, q, q.id if q.id in newest_ids else None)
        states[q.id] = {'decision': decision, 'can_decide': ready and not decision and closed is None,
                        'closed_reason': closed, 'agreed_price': agreed.get(q.project_id) == q.id,
                        'final_bid': q.source == BID_SOURCE}
    return states


def _quotation_subject(db, project_id, quotation_id):
    published = db.scalars(select(ProjectQuotation).where(
        ProjectQuotation.project_id == project_id, ProjectQuotation.published_at.is_not(None))
        .order_by(ProjectQuotation.version.desc())).all()
    quotation = next((q for q in published if q.id == quotation_id), None)
    if quotation is None:
        raise HTTPException(404, 'Quotation not found.')
    closed = _closed_reason(db, project_id, quotation, published[0].id)
    if closed:
        raise HTTPException(409, closed)
    return quotation


def _accepted_quotations(db, project_id):
    """Accepted quotations, the newest acceptance first; the first one is the agreed price."""
    if not _table_ready(db):
        return []
    return db.scalars(select(ProjectQuotation).join(ClientDecision, ClientDecision.subject_id == ProjectQuotation.id)
                      .where(ClientDecision.project_id == project_id, ClientDecision.subject_type == QUOTATION,
                             ClientDecision.decision == APPROVED).order_by(ClientDecision.id.desc())).all()


def final_bid_accepted(db, project_id):
    return any(q.source == BID_SOURCE for q in _accepted_quotations(db, project_id))


def _next_stage(db, project_id, subject_type, decision, final_bid):
    """The stage this decision moves the project to, or None to leave it."""
    stage = workflow.current_stage(db, project_id)
    if subject_type == PUBLICATION and decision == APPROVED:
        return 'client_approved' if stage in ('for_approval', 'client_rejected') else None
    if decision == APPROVED or (subject_type == QUOTATION and not final_bid):
        return None
    if stage == 'bid_finalized' and final_bid_accepted(db, project_id):
        return None  # the bid accepted earlier still stands
    # A bid rejected before the plan is decided leaves the plan waiting for its own decision.
    open_stages = ('client_approved', 'bid_finalized') if final_bid else ('for_approval', 'client_approved', 'bid_finalized')
    return 'client_rejected' if stage in open_stages else None


def decide(db, client, project_id, data):
    from app.services.client_intake_service import own_project
    if not _table_ready(db):
        raise HTTPException(503, 'Admin must finish the Client-decision database setup first.')
    # End the read snapshot taken while signing in, so that after waiting for the project
    # lock the checks below see what the Admin just published.
    db.commit()
    project = own_project(db, client, project_id)
    final_bid = False
    if data.subject_type == PUBLICATION:
        document = _shown_publication(db, project.id)
        if document is None:
            raise HTTPException(409, 'There is no approved plan with costs to decide on right now.')
        if document['publication_id'] != data.subject_id:
            raise HTTPException(409, 'VED has updated this plan or its costs. Reload the page and decide on the current version.')
        version, name = document['publication_id'], 'the plan and its BOM'
    else:
        quotation = _quotation_subject(db, project.id, data.subject_id)
        final_bid = quotation.source == BID_SOURCE
        version = quotation.version
        name = f"{'final bid, ' if final_bid else ''}quotation version {version} ({quotation.currency} {quotation.amount:,.2f})"
    already = HTTPException(409, 'You have already decided on this version. A decision cannot be changed.')
    if _decided(db, project.id, data.subject_type, data.subject_id):
        raise already
    stage = _next_stage(db, project.id, data.subject_type, data.decision, final_bid)
    row = ClientDecision(project_id=project.id, subject_type=data.subject_type, subject_id=data.subject_id,
                         subject_version=version, decision=data.decision, reason=data.reason, decided_by=client.id)
    try:
        with db.begin_nested():
            db.add(row)
    except IntegrityError:
        raise already from None
    text = f'Client {data.decision} {name}.'
    record(db, client, 'CLIENT_DECISION_RECORDED', 'project', project.id, text)
    if stage:
        workflow.record(db, project.id, stage, client, f'{text} Reason: {data.reason}' if data.reason else text)
    db.commit()
    db.refresh(row)
    return {'id': row.id, 'subject_type': row.subject_type, 'subject_id': row.subject_id,
            'subject_version': row.subject_version, **client_response(row)}


def decisions(db, project):
    """Every decision, newest first, with who decided (Admin and the assigned Designer)."""
    if not _table_ready(db):
        return []
    rows = db.scalars(select(ClientDecision).where(ClientDecision.project_id == project.id)
                      .order_by(ClientDecision.id.desc())).all()
    if not rows:
        return []
    from app.models.client_workflow import DraftBomPublication
    ids = lambda kind: [row.subject_id for row in rows if row.subject_type == kind]
    names = {user.id: user.display_name for user in db.scalars(select(User).where(User.id.in_({row.decided_by for row in rows})))}
    quotations = {q.id: q for q in db.scalars(select(ProjectQuotation).where(ProjectQuotation.id.in_(ids(QUOTATION))))} if ids(QUOTATION) else {}
    boms = {p.admin_activity_id: (p.document.get('estimate') or {}) for p in db.scalars(select(DraftBomPublication).where(
        DraftBomPublication.admin_activity_id.in_(ids(PUBLICATION))))} if ids(PUBLICATION) else {}
    texts = dict(db.execute(select(ProcessTerms.id, ProcessTerms.body).where(ProcessTerms.id.in_(ids(PROCESS_TERMS)))).all()) if ids(PROCESS_TERMS) else {}
    shown = _shown_publication(db, project.id) if ids(PUBLICATION) else None
    agreed = next((q.id for q in _accepted_quotations(db, project.id)), None)
    result = []
    for row in rows:
        quotation = quotations.get(row.subject_id) if row.subject_type == QUOTATION else None
        bom = boms.get(row.subject_id, {}) if row.subject_type == PUBLICATION else {}
        result.append({
            'id': row.id, 'subject_type': row.subject_type, 'subject_id': row.subject_id, 'subject_version': row.subject_version,
            **client_response(row), 'decided_by_name': names.get(row.decided_by),
            'final_bid': bool(quotation and quotation.source == BID_SOURCE),
            'amount': str(quotation.amount) if quotation else bom.get('total'),
            'currency': quotation.currency if quotation else bom.get('currency'),
            'agreed_price': quotation is not None and quotation.id == agreed,
            # The exact text the Client agreed to before the request (T2.2).
            'terms_body': texts.get(row.subject_id) if row.subject_type == PROCESS_TERMS else None,
            # The plan or its costs changed after this decision, so the Client decides again.
            'outdated': row.subject_type == PUBLICATION and (shown or {}).get('publication_id') != row.subject_id})
    return result


def bom_replaced(db, project_id, actor):
    """A price refresh replaced a BOM the Client had decided on, so they are asked again."""
    if workflow.current_stage(db, project_id) in ('client_approved', 'client_rejected'):
        workflow.record(db, project_id, 'for_approval', actor, 'The approved BOM changed, so the Client decides again.')


def bid_reoffered(db, project_id, actor, note):
    """After the Client rejects a final bid, the next one returns the project to "Bid finalized"."""
    if not _table_ready(db) or workflow.current_stage(db, project_id) != 'client_rejected':
        return
    last = db.scalar(select(ClientDecision).where(ClientDecision.project_id == project_id, ClientDecision.subject_type != PROCESS_TERMS)
                     .order_by(ClientDecision.id.desc()).limit(1))
    if last is None or last.subject_type != QUOTATION or last.decision != REJECTED:
        return
    if db.get(ProjectQuotation, last.subject_id).source == BID_SOURCE:
        workflow.record(db, project_id, 'bid_finalized', actor, note)
