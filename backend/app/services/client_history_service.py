"""A Client's own view of their project's visits and history (redesign, 24 December 2026).

Everything is read from records that already exist, and only what the Client was shown or did
themselves is listed: no visit notes, unpublished quotations, Designer drafts or Admin-only
stage changes. Rates never appear; an amount is only ever a published quotation's.
"""
from sqlalchemy import select

from app.models import User
from app.models.client_decision import ClientDecision
from app.models.client_workflow import DraftBomPublication, ProjectPublication
from app.models.project_quotation import ProjectQuotation
from app.models.project_workflow import ProjectWorkflowEvent
from app.models.site_visit import SiteVisit
from app.services import client_decision_service as decisions
from app.services import quotation_service as quotations
from app.services import site_visit_service as visits
from app.services.client_intake_service import own_project


def _visits(db, project_id):
    if not visits._table_ready(db):
        return []
    return db.scalars(select(SiteVisit).where(SiteVisit.project_id == project_id)
                      .order_by(SiteVisit.scheduled_start.desc(), SiteVisit.id.desc())).all()


def site_visits(db, client, project_id):
    """Every visit to the Client's own project, newest first: booked, completed and cancelled."""
    project = own_project(db, client, project_id)
    return [{'id': visit.id, 'scheduled_start': visit.scheduled_start, 'scheduled_end': visit.scheduled_end,
             'status': visit.status} for visit in _visits(db, project.id)]


def _workflow_events(db, project_id, client):
    rows = db.scalars(select(ProjectWorkflowEvent).where(ProjectWorkflowEvent.project_id == project_id)
                      .order_by(ProjectWorkflowEvent.id)).all()
    people = {user.id: user for user in db.scalars(
        select(User).where(User.id.in_({row.actor_user_id for row in rows})))} if rows else {}
    sent = designing = False
    for row in rows:
        actor = people.get(row.actor_user_id)
        if row.stage == 'submitted' and actor is not None and actor.role.name == 'CLIENT':
            yield {'kind': 'request_sent_again' if sent else 'request_sent', 'at': row.created_at, 'mine': actor.id == client.id}
            sent = True
        elif row.stage == 'returned_to_client':
            yield {'kind': 'request_returned', 'at': row.created_at, 'note': row.note,
                   'by_name': (actor.display_name if actor else None) or 'VED Admin'}
        elif row.stage == 'for_design' and not designing:
            # Later moves back to design are between the Admin and the Designer.
            designing = True
            yield {'kind': 'design_started', 'at': row.created_at}
        elif row.stage in ('in_progress', 'completed'):
            yield {'kind': 'work_started' if row.stage == 'in_progress' else 'work_completed', 'at': row.created_at}


def _plan_events(db, project_id):
    sent = [*db.scalars(select(DraftBomPublication.created_at).where(DraftBomPublication.project_id == project_id)),
            *db.scalars(select(ProjectPublication.approved_at).where(ProjectPublication.project_id == project_id))]
    for index, at in enumerate(sorted(sent)):
        yield {'kind': 'plan_updated' if index else 'plan_sent', 'at': at}


def _decision_events(db, project_id, client, published):
    if not decisions._table_ready(db):
        return
    for row in db.scalars(select(ClientDecision).where(ClientDecision.project_id == project_id)):
        event = {'at': row.decided_at, 'mine': row.decided_by == client.id, 'decision': row.decision, 'note': row.reason}
        if row.subject_type == decisions.PROCESS_TERMS:
            yield {**event, 'kind': 'terms_agreed', 'version': row.subject_version}
        elif row.subject_type == decisions.PUBLICATION:
            yield {**event, 'kind': 'plan_decided'}
        elif row.subject_id in published:
            yield {**event, 'kind': 'quotation_decided', **published[row.subject_id]}


def history(db, client, project_id):
    """What happened on the Client's own project, newest first."""
    project = own_project(db, client, project_id)
    rows = db.scalars(select(ProjectQuotation).where(ProjectQuotation.project_id == project.id,
        ProjectQuotation.published_at.is_not(None))).all() if quotations._table_ready(db) else []
    published = {row.id: {'version': row.version, 'amount': str(row.amount), 'currency': row.currency,
                          'final_bid': row.source == quotations.BID_SOURCE} for row in rows}
    events = [*_workflow_events(db, project.id, client), *_plan_events(db, project.id),
              *({'kind': 'visit_completed', 'at': visit.scheduled_start} for visit in _visits(db, project.id)
                if visit.status == 'completed'),
              *({'kind': 'quotation_sent', 'at': row.published_at, **published[row.id]} for row in rows),
              *_decision_events(db, project.id, client, published)]
    # Times have no fractions, so within one second the order above decides: a decision comes after
    # what it decides on, and workflow events keep the order they were saved in.
    return sorted(events, key=lambda event: event['at'])[::-1]
