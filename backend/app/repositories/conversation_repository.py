"""The newest message of each project and contact conversation, in one shape for paging.

Who may see what comes from the two existing repositories, so this list never shows more than
the conversations themselves do.
"""
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import aliased, joinedload

from app.models import Project, User
from app.models.client_workflow import ProjectAssignment
from app.models.contact_message import ContactMessage
from app.models.project_message import ProjectMessage
from app.repositories.contact_repository import visible as visible_contact
from app.repositories.project_message_repository import visible_projects

PROJECT, CONTACT = 'project', 'contact'


def _older(query, before, kind, moment, identity):
    """Rows after the cursor in the shared order: newest first, then by kind, then by highest id."""
    if before is None:
        return query
    at, last_kind, last_id = before
    if kind > last_kind:
        return query.where(moment <= at)
    if kind < last_kind:
        return query.where(moment < at)
    return query.where(or_(moment < at, and_(moment == at, identity < last_id)))


def projects(db, user, before, limit):
    """(project, newest message, its time) for each project with messages."""
    newest = (select(ProjectMessage.project_id, func.max(ProjectMessage.id).label('id'))
              .where(ProjectMessage.project_id.in_(visible_projects(user))).group_by(ProjectMessage.project_id).subquery())
    query = (select(Project, ProjectMessage, ProjectMessage.created_at).join(newest, newest.c.project_id == Project.id)
             .join(ProjectMessage, ProjectMessage.id == newest.c.id))
    return db.execute(_older(query, before, PROJECT, ProjectMessage.created_at, Project.id)
                      .order_by(ProjectMessage.created_at.desc(), Project.id.desc()).limit(limit)).all()


def contacts(db, user, before, limit):
    """(first message, newest message, its time) for each contact conversation."""
    last = aliased(ContactMessage)
    root_id = func.coalesce(ContactMessage.thread_id, ContactMessage.id)
    newest = select(root_id.label('root_id'), func.max(ContactMessage.id).label('id')).group_by(root_id).subquery()
    # Before replies became messages, the Admin's one reply was saved on the first message.
    moment = case((and_(last.id == ContactMessage.id, ContactMessage.reply.is_not(None)),
                   func.coalesce(ContactMessage.replied_at, ContactMessage.created_at)), else_=last.created_at)
    query = (select(ContactMessage, last, moment.label('moment')).join(newest, newest.c.root_id == ContactMessage.id)
             .join(last, last.id == newest.c.id)
             .where(ContactMessage.thread_id.is_(None), visible_contact(ContactMessage, user)))
    return db.execute(_older(query, before, CONTACT, moment, ContactMessage.id)
                      .order_by(moment.desc(), ContactMessage.id.desc()).limit(limit)).all()


def clients(db, project_ids):
    """{project id: Client id}"""
    return dict(db.execute(select(ProjectAssignment.project_id, ProjectAssignment.client_id)
                           .where(ProjectAssignment.project_id.in_(project_ids))).all()) if project_ids else {}


def people(db, ids):
    return {person.id: person for person in db.scalars(select(User).where(User.id.in_(ids))
                                                       .options(joinedload(User.role)))} if ids else {}
