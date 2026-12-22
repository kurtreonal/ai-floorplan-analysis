"""When a Client is free for a site visit (panel items S5, S6; ticket T5.2).

Only the project's Client adds or removes times; the Admin and the assigned Designer read them.
While the Client has upcoming times, a site visit must fit inside them. Without any, a visit can
be booked for any future time (user decision, 23 December 2026), so a Client who enters nothing
cannot block the project.
"""
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import inspect

from app.models import User
from app.models.client_availability import ClientAvailabilitySlot
from app.models.client_workflow import ProjectAssignment
from app.repositories import client_availability_repository as repository
from app.repositories.project_message_repository import find_project
from app.services.activity_log import record
from app.services.client_intake_service import own_project

MIN_MINUTES = 30
MAX_HOURS = 24
MAX_DAYS_AHEAD = 365
MAX_UPCOMING = 30


def _ready(db):
    """The table is additive (python -m app.core.schema); older databases may not have it yet."""
    key = ('table', ClientAvailabilitySlot.__tablename__)
    if key not in db.info:
        db.info[key] = inspect(db.connection()).has_table(ClientAvailabilitySlot.__tablename__)
    return db.info[key]


def _when(slot):
    end = slot.ends_at.strftime('%H:%M' if slot.ends_at.date() == slot.starts_at.date() else '%d %b %Y, %H:%M')
    return f"{slot.starts_at.strftime('%d %b %Y, %H:%M')}–{end}"


def _join(slots):
    """[start, end] pairs with touching slots joined: 9–12 and 12–15 are one free time, 9–15."""
    joined = []
    for slot in slots:
        if joined and slot.starts_at <= joined[-1][1]:
            joined[-1][1] = max(joined[-1][1], slot.ends_at)
        else:
            joined.append([slot.starts_at, slot.ends_at])
    return joined


def _inside(windows, start, end):
    return any(opens <= start and end <= closes for opens, closes in windows)


def allows(db, project_id, start, end):
    """Whether a visit may take this time. Always true while no upcoming times are given."""
    windows = _join(repository.upcoming(db, project_id, datetime.now())) if _ready(db) else []
    return not windows or _inside(windows, start, end)


def _depends(slot, windows, visits):
    """A booked visit needs this slot when it uses part of it and fits the times as they are now."""
    return any(start < slot.ends_at and end > slot.starts_at and _inside(windows, start, end) for start, end in visits)


def _visits(db, project_id):
    from app.services.site_visit_service import booked_times
    return booked_times(db, project_id)


def _listing(db, project_id):
    slots = repository.upcoming(db, project_id, datetime.now()) if _ready(db) else []
    windows, visits = _join(slots), _visits(db, project_id) if slots else []
    assignment = db.get(ProjectAssignment, project_id)
    client = db.get(User, assignment.client_id) if assignment else None
    return {'client_name': (client.display_name or 'VED Client') if client else None, 'writable': _ready(db),
            'slots': [{'id': slot.id, 'starts_at': slot.starts_at.isoformat(), 'ends_at': slot.ends_at.isoformat(),
                       'has_visit': _depends(slot, windows, visits)} for slot in slots],
            'windows': [{'starts_at': opens.isoformat(), 'ends_at': closes.isoformat()} for opens, closes in windows],
            'limits': {'min_minutes': MIN_MINUTES, 'max_days_ahead': MAX_DAYS_AHEAD, 'max_upcoming': MAX_UPCOMING}}


def listing(db, user, project_id):
    if find_project(db, user, project_id) is None:
        raise HTTPException(404, 'Project not found.')
    return _listing(db, project_id)


def _locked(db, client, project_id):
    # A fresh snapshot after the lock, so a slot or visit saved while waiting is seen.
    db.commit()
    project = own_project(db, client, project_id)
    if not _ready(db):
        raise HTTPException(503, 'Admin must finish the availability database setup first.')
    return project


def add(db, client, project_id, data):
    project = _locked(db, client, project_id)
    now, length = datetime.now(), data.ends_at - data.starts_at
    if data.starts_at <= now:
        raise HTTPException(422, 'Choose a time in the future.')
    if length <= timedelta(0):
        raise HTTPException(422, 'The time must end after it starts.')
    if not timedelta(minutes=MIN_MINUTES) <= length <= timedelta(hours=MAX_HOURS):
        raise HTTPException(422, f'Each time must be between {MIN_MINUTES} minutes and {MAX_HOURS} hours long.')
    if data.ends_at > now + timedelta(days=MAX_DAYS_AHEAD):
        raise HTTPException(422, 'Choose a time within the next year.')
    slots = repository.upcoming(db, project.id, now)
    clash = next((slot for slot in slots if data.starts_at < slot.ends_at and data.ends_at > slot.starts_at), None)
    if clash:
        raise HTTPException(422, f'This overlaps a time you already added: {_when(clash)}.')
    if len(slots) >= MAX_UPCOMING:
        raise HTTPException(422, f'You can have up to {MAX_UPCOMING} upcoming times. Remove one first.')
    slot = ClientAvailabilitySlot(client_user_id=client.id, project_id=project.id,
                                  starts_at=data.starts_at, ends_at=data.ends_at)
    db.add(slot)
    record(db, client, 'CLIENT_AVAILABILITY_ADDED', 'project', project.id, f'Client is available {_when(slot)}.')
    db.commit()
    return _listing(db, project.id)


def remove(db, client, project_id, slot_id):
    project = _locked(db, client, project_id)
    slots = repository.upcoming(db, project.id, datetime.now())
    slot = next((item for item in slots if item.id == slot_id), None)
    if slot is None:
        raise HTTPException(404, 'This time was already removed or has passed.')
    if _depends(slot, _join(slots), _visits(db, project.id)):
        raise HTTPException(409, 'A site visit is booked in this time. Message VED to change the visit first.')
    record(db, client, 'CLIENT_AVAILABILITY_REMOVED', 'project', project.id, f'Client is no longer available {_when(slot)}.')
    db.delete(slot)
    db.commit()
    return _listing(db, project.id)
