"""Project workflow stages (panel item S4, ticket T1.1).

The latest `project_workflow_events` row is a project's current stage. Projects with no
events yet get a stage derived from today's signals (intake status, draft decisions,
publications), so older projects show a sensible stage without a data migration.

Existing actions record stages automatically (`record`). Those reflect facts that
already happened, so they are not checked against TRANSITIONS. An Admin moving a project
by hand (`transition`) is checked, and an illegal move is refused with 409.
"""
from fastapi import HTTPException
from sqlalchemy import func, select

from app.models import Project, User
from app.models.project_workflow import ProjectWorkflowEvent

STAGES = (
    'submitted', 'for_validation', 'returned_to_client', 'site_visit_scheduled',
    'for_quotation', 'for_design', 'for_review', 'for_approval', 'client_approved',
    'client_rejected', 'bid_finalized', 'in_progress', 'completed',
)
LABELS = {
    # for_validation is reached by the Admin's Validate decision (T3.1), so it reads "Validated".
    'submitted': 'Submitted', 'for_validation': 'Validated',
    'returned_to_client': 'Returned to client', 'site_visit_scheduled': 'Site visit scheduled',
    'for_quotation': 'For quotation', 'for_design': 'For design', 'for_review': 'For review',
    'for_approval': 'For client approval', 'client_approved': 'Client approved',
    'client_rejected': 'Client rejected', 'bid_finalized': 'Bid finalized',
    'in_progress': 'In progress', 'completed': 'Completed',
}
# Where an Admin may move a project by hand from each stage.
TRANSITIONS = {
    'submitted': ('for_validation', 'returned_to_client'),
    'for_validation': ('returned_to_client', 'site_visit_scheduled', 'for_quotation', 'for_design'),
    'returned_to_client': ('submitted', 'for_validation'),
    'site_visit_scheduled': ('for_quotation', 'for_design'),
    'for_quotation': ('site_visit_scheduled', 'for_design'),
    'for_design': ('for_review', 'site_visit_scheduled'),
    'for_review': ('for_design', 'for_approval'),
    'for_approval': ('client_approved', 'client_rejected', 'for_design'),
    'client_approved': ('bid_finalized',),
    'client_rejected': ('for_design', 'for_quotation'),
    'bid_finalized': ('in_progress',),
    'in_progress': ('completed',),
    'completed': (),
}
# Stages before design work starts; assigning a Designer moves these to for_design.
BEFORE_DESIGN = frozenset({'submitted', 'for_validation', 'returned_to_client',
                           'site_visit_scheduled', 'for_quotation'})


def _latest_events(db, project_ids):
    if not project_ids:
        return {}
    latest = (select(ProjectWorkflowEvent.project_id, func.max(ProjectWorkflowEvent.id).label('id'))
              .where(ProjectWorkflowEvent.project_id.in_(project_ids))
              .group_by(ProjectWorkflowEvent.project_id).subquery())
    rows = db.scalars(select(ProjectWorkflowEvent).join(latest, ProjectWorkflowEvent.id == latest.c.id))
    return {row.project_id: row for row in rows}


def derived_stage(db, project_id):
    """A stage for a project with no recorded events, from today's signals."""
    from app.models.client_workflow import ProjectAssignment, ProjectPublication
    from app.services.intake_schema import details
    assignment = db.get(ProjectAssignment, project_id)
    if assignment is not None and details(db, assignment, 'intake_details').get('status') == 'pending_admin':
        return 'submitted'
    if db.scalar(select(ProjectPublication.id).where(ProjectPublication.project_id == project_id).limit(1)):
        return 'for_approval'
    from app.services.approved_draft_presentation import approved_drafts
    if approved_drafts(db, project_id):
        return 'for_approval'
    if _has_submitted_draft(db, project_id):
        return 'for_review'
    return 'for_design'


def _has_submitted_draft(db, project_id):
    from app.models import FloorPlan, FloorPlanInterpretationReview as Review, FloorPlanInterpretationRun as Run, ProjectFloor
    from app.services.draft_approval_service import latest_action
    reviews = db.scalars(select(Review.id).join(Run, Review.interpretation_run_id == Run.id)
                         .join(FloorPlan, Run.floor_plan_id == FloorPlan.id)
                         .join(ProjectFloor, FloorPlan.project_floor_id == ProjectFloor.id)
                         .where(ProjectFloor.project_id == project_id))
    return any((action := latest_action(db, review_id)) is not None and action.action == 'DRAFT_SUBMITTED'
               for review_id in reviews)


def current_stages(db, project_ids):
    """{project_id: stage} for many projects at once."""
    events = _latest_events(db, list(project_ids))
    return {pid: events[pid].stage if pid in events else derived_stage(db, pid) for pid in project_ids}


def current_stage(db, project_id):
    return current_stages(db, [project_id])[project_id]


def record(db, project_id, stage, actor, note=None):
    """Record a stage reached by an existing action. Skips a repeat of the current stage."""
    if stage not in LABELS:
        raise ValueError(f'Unknown workflow stage: {stage}')
    latest = _latest_events(db, [project_id]).get(project_id)
    if latest is not None and latest.stage == stage:
        return latest
    event = ProjectWorkflowEvent(project_id=project_id, stage=stage, actor_user_id=actor.id,
                                 note=(note or None) and note[:500])
    db.add(event)
    db.flush()
    return event


def transition(db, project, stage, actor, note=None):
    """Admin moves a project by hand; only moves listed in TRANSITIONS are allowed."""
    db.scalar(select(Project.id).where(Project.id == project.id).with_for_update())
    current = current_stage(db, project.id)
    if stage not in TRANSITIONS.get(current, ()):
        raise HTTPException(409, f'A project that is "{LABELS[current]}" cannot move to "{LABELS.get(stage, stage)}".')
    if stage == 'in_progress':
        from app.services.client_decision_service import final_bid_accepted
        if not final_bid_accepted(db, project.id):
            raise HTTPException(409, 'Work can start once the Client has accepted the final bid.')
    from app.services import intake_validation_service as intake_check
    intake_check.require_move(db, project, stage, note)
    event = record(db, project.id, stage, actor, note.strip() if note else note)
    intake_check.record_decision(db, project, stage, actor, note)
    return event


def history(db, project_id):
    rows = db.scalars(select(ProjectWorkflowEvent).where(ProjectWorkflowEvent.project_id == project_id)
                      .order_by(ProjectWorkflowEvent.created_at, ProjectWorkflowEvent.id)).all()
    names = {user.id: user.display_name for user in db.scalars(
        select(User).where(User.id.in_({row.actor_user_id for row in rows})))} if rows else {}
    return [{'stage': row.stage, 'label': LABELS[row.stage], 'note': row.note, 'created_at': row.created_at,
             'actor_name': names.get(row.actor_user_id)} for row in rows]


def summary(db, project_id, *, can_move=False):
    stage = current_stage(db, project_id)
    from app.services import intake_validation_service as intake_check
    checklist = intake_check.checklist(db, db.get(Project, project_id)) if stage in intake_check.CHECKLIST_STAGES else None
    return {'stage': stage, 'label': LABELS[stage], 'history': history(db, project_id), 'checklist': checklist,
            'allowed_next': [{'stage': s, 'label': LABELS[s]} for s in TRANSITIONS[stage]] if can_move else []}


def return_details(db, project_ids):
    """{project_id: fields} for every given project: the Admin's note, name and time while the
    request is returned to the Client (T3.1), and None in each field otherwise."""
    events = {pid: event for pid, event in _latest_events(db, list(project_ids)).items()
              if event.stage == 'returned_to_client'}
    names = dict(db.execute(select(User.id, User.display_name).where(
        User.id.in_({event.actor_user_id for event in events.values()}))).all()) if events else {}
    result = {}
    for pid in project_ids:
        event = events.get(pid)
        # Never an email address: the Client reads this.
        result[pid] = {'return_note': event.note if event else None,
                       'returned_by_name': (names.get(event.actor_user_id) or 'VED Admin') if event else None,
                       'returned_at': event.created_at.isoformat() if event and event.created_at else None}
    return result
