"""Site visits (panel items S21, S6; ticket T3.2).

The Admin or the assigned Designer schedules a visit for a future time; it is then marked
completed (once it has started) or cancelled. While the Client has given upcoming free times
(client_availability_service, T5.2), a visit must fit inside them.
"""
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import inspect, select

from app.models import Project, User
from app.models.site_visit import SiteVisit
from app.services.activity_log import record


def _table_ready(db):
    """site_visits is additive (python -m app.core.schema); older databases may not have it yet."""
    key = ('table', SiteVisit.__tablename__)
    if key not in db.info:
        db.info[key] = inspect(db.connection()).has_table(SiteVisit.__tablename__)
    return db.info[key]


def _require_table(db):
    if not _table_ready(db):
        raise HTTPException(503, 'Admin must finish the site-visit database setup before scheduling visits.')


def _when(value):
    return value.strftime('%d %b %Y, %H:%M')


def response(db, visit):
    names = {uid: db.get(User, uid) for uid in {visit.scheduled_by, visit.updated_by} if uid}
    return {'id': visit.id, 'project_id': visit.project_id, 'scheduled_start': visit.scheduled_start.isoformat(),
            'scheduled_end': visit.scheduled_end.isoformat(), 'status': visit.status, 'notes': visit.notes,
            'scheduled_by_name': getattr(names.get(visit.scheduled_by), 'display_name', None),
            'updated_by_name': getattr(names.get(visit.updated_by), 'display_name', None)}


def visits(db, project):
    if not _table_ready(db):
        return []
    rows = db.scalars(select(SiteVisit).where(SiteVisit.project_id == project.id)
                      .order_by(SiteVisit.scheduled_start, SiteVisit.id)).all()
    return [response(db, visit) for visit in rows]


def next_visits(db, project_ids):
    """{project_id: {scheduled_start, scheduled_end}} of the earliest upcoming scheduled visit."""
    if not project_ids or not _table_ready(db):
        return {}
    rows = db.scalars(select(SiteVisit).where(SiteVisit.project_id.in_(list(project_ids)), SiteVisit.status == 'scheduled',
                                              SiteVisit.scheduled_end > datetime.now())
                      .order_by(SiteVisit.scheduled_start, SiteVisit.id)).all()
    upcoming = {}
    for visit in rows:
        upcoming.setdefault(visit.project_id, {'scheduled_start': visit.scheduled_start.isoformat(),
                                               'scheduled_end': visit.scheduled_end.isoformat()})
    return upcoming


def booked_times(db, project_id):
    """(start, end) of the scheduled visits that have not ended."""
    if not _table_ready(db):
        return []
    return [tuple(row) for row in db.execute(select(SiteVisit.scheduled_start, SiteVisit.scheduled_end).where(
        SiteVisit.project_id == project_id, SiteVisit.status == 'scheduled', SiteVisit.scheduled_end > datetime.now()))]


def schedule(db, actor, project, data):
    from app.services import client_availability_service as availability
    _require_table(db)
    db.commit()  # a fresh snapshot after the lock, so times the Client changed while waiting are seen
    db.scalar(select(Project.id).where(Project.id == project.id).with_for_update())
    if data.scheduled_start <= datetime.now():
        raise HTTPException(422, 'Choose a visit time in the future.')
    if data.scheduled_end <= data.scheduled_start:
        raise HTTPException(422, 'The visit must end after it starts.')
    if not availability.allows(db, project.id, data.scheduled_start, data.scheduled_end):
        raise HTTPException(422, 'The Client is not free for this whole visit. Choose a time inside their free times.')
    visit = SiteVisit(project_id=project.id, scheduled_start=data.scheduled_start, scheduled_end=data.scheduled_end,
                      status='scheduled', notes=data.notes or None, scheduled_by=actor.id)
    db.add(visit)
    db.flush()
    record(db, actor, 'SITE_VISIT_SCHEDULED', 'project', project.id, f'Site visit scheduled for {_when(visit.scheduled_start)}.')
    # Record the stage only where the workflow allows it (for example not after Client approval).
    from app.services import project_workflow_service as workflow
    if 'site_visit_scheduled' in workflow.TRANSITIONS.get(workflow.current_stage(db, project.id), ()):
        workflow.record(db, project.id, 'site_visit_scheduled', actor,
                        f'Site visit scheduled for {_when(visit.scheduled_start)}–{visit.scheduled_end.strftime("%H:%M")}.')
    db.commit()
    return response(db, visit)


def update(db, actor, project, visit_id, data):
    _require_table(db)
    db.scalar(select(Project.id).where(Project.id == project.id).with_for_update())
    visit = db.scalar(select(SiteVisit).where(SiteVisit.id == visit_id, SiteVisit.project_id == project.id))
    if visit is None:
        raise HTTPException(404, 'Site visit not found.')
    if visit.status != 'scheduled':
        raise HTTPException(409, f'This visit is already {visit.status}.')
    if data.status == 'completed' and visit.scheduled_start > datetime.now():
        raise HTTPException(409, 'A visit can be marked completed once it has started.')
    visit.status, visit.updated_by = data.status, actor.id
    if data.notes:
        visit.notes = data.notes
    record(db, actor, f'SITE_VISIT_{data.status.upper()}', 'project', project.id,
           f'Site visit of {_when(visit.scheduled_start)} marked {data.status}.')
    db.commit()
    return response(db, visit)


def require_completed_visit(db, project_id, message='This project needs a completed site visit before its estimate is '
                            'published to the Client. Quotations can still be published.'):
    """The publication gate (T3.2b): with the Admin setting on, a completed visit must exist."""
    from app.services.application_defaults_service import effective
    if not effective(db).get('require_site_visit_before_publication'):
        return
    completed = _table_ready(db) and db.scalar(select(SiteVisit.id).where(
        SiteVisit.project_id == project_id, SiteVisit.status == 'completed').limit(1))
    if not completed:
        raise HTTPException(409, message)
