"""Project messages between the Client, the Admin and the assigned Designer (T5.1, owner answer Q9).

Text only, and append-only. The separate Contact Admin inbox (contact_service) is unchanged.
Everyone else gets 404, the same answer as for a project that does not exist.
"""
from fastapi import HTTPException
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError

from app.models.client_workflow import ProjectAssignment
from app.models.project_message import ProjectMessage, ProjectMessageRead
from app.repositories import project_message_repository as repository
from app.services.activity_log import record

PAGE = 30


def _ready(db):
    """Both tables are additive (python -m app.core.schema); older databases may lack them."""
    key = ('table', ProjectMessage.__tablename__)
    if key not in db.info:
        tables = inspect(db.connection())
        db.info[key] = all(tables.has_table(model.__tablename__) for model in (ProjectMessage, ProjectMessageRead))
    return db.info[key]


def _project(db, user, project_id):
    project = repository.find_project(db, user, project_id)
    if project is None:
        raise HTTPException(404, 'Project not found.')
    return project


def _name(person):
    # Never an email address: Clients and Designers see each other here.
    return person.display_name or f'VED {person.role.name.title()}'


def _message(row, user, people):
    sender = people.get(row.sender_user_id)
    return {'id': row.id, 'body': row.body, 'created_at': row.created_at.isoformat() if row.created_at else None,
            'mine': row.sender_user_id == user.id, 'sender_name': _name(sender) if sender else 'Removed user',
            'sender_role': sender.role.name if sender else None}


def _participants(db, project):
    """Who can read this conversation, for the page to show. Every Admin takes part."""
    assignment = db.get(ProjectAssignment, project.id)
    people = repository.people(db, {project.owner_id, *([assignment.client_id] if assignment else [])})
    client = people.get(assignment.client_id) if assignment else None
    owner = people.get(project.owner_id)
    return {'client': _name(client) if client else None,
            # A new request is owned by the reviewing Admin until a Designer is assigned.
            'designer': _name(owner) if owner and owner.role.name == 'DESIGNER' else None}


def listing(db, user, project_id, before=None):
    project = _project(db, user, project_id)
    rows = repository.page(db, project.id, before, PAGE + 1) if _ready(db) else []
    shown = rows[:PAGE]
    people = repository.people(db, {row.sender_user_id for row in shown})
    return {'project_name': project.name, 'participants': _participants(db, project), 'writable': _ready(db),
            'items': [_message(row, user, people) for row in reversed(shown)],
            'next_before': shown[-1].id if len(rows) > PAGE else None}


def send(db, user, project_id, data):
    project = _project(db, user, project_id)
    if not _ready(db):
        raise HTTPException(503, 'Finish the project messages database setup first.')
    row = ProjectMessage(project_id=project.id, sender_user_id=user.id, request_id=str(data.request_id), body=data.body)
    try:
        with db.begin_nested():
            db.add(row)
    except IntegrityError:
        row = repository.find_request(db, project.id, user.id, str(data.request_id))
        if row is None:
            raise
        if row.body != data.body:
            raise HTTPException(409, 'This message was already sent with different text. Reload the conversation.') from None
    else:
        # The activity log says that a message was sent, never what it said.
        record(db, user, 'PROJECT_MESSAGE_SENT', 'project', project.id, 'Sent a project message.')
    db.commit()
    db.refresh(row)
    return _message(row, user, {user.id: user})


def mark_read(db, user, project_id, through_id):
    """Move this reader's mark forward, never back and never past the newest message."""
    project = _project(db, user, project_id)
    last = repository.newest_through(db, project.id, through_id) if _ready(db) else None
    if last is not None:
        row = repository.read_row(db, project.id, user.id)
        if row is None:
            try:
                with db.begin_nested():
                    db.add(ProjectMessageRead(project_id=project.id, user_id=user.id, last_read_message_id=last))
            except IntegrityError:  # the same person has the project open in another tab
                row = repository.read_row(db, project.id, user.id)
        if row is not None and row.last_read_message_id < last:
            row.last_read_message_id = last
        db.commit()
    return unread(db, user)


def unread(db, user):
    """This reader's unread messages by project, newest first. Own messages never count."""
    rows = repository.unread(db, user) if _ready(db) else []
    people = repository.people(db, {message.sender_user_id for *_, message in rows})
    return {'total': sum(count for _, _, count, _ in rows),
            'projects': [{'project_id': identity, 'project_name': name, 'unread': count,
                          'latest': _message(message, user, people)} for identity, name, count, message in rows]}
