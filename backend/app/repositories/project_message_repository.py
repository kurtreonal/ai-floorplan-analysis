from sqlalchemy import and_, func, select

from app.models import Project, User
from app.models.client_workflow import ProjectAssignment
from app.models.project_message import ProjectMessage, ProjectMessageRead


def visible_projects(user):
    """Ids of the active projects this user takes part in: the one rule for reading, posting and
    counting. A Designer takes part while assigned, so a reassignment moves access at once."""
    query = select(Project.id).where(Project.status != 'archived')
    role = user.role.name
    if role == 'ADMIN':
        return query
    if role == 'DESIGNER':
        return query.where(Project.owner_id == user.id)
    if role == 'CLIENT':
        return query.where(Project.id.in_(select(ProjectAssignment.project_id).where(ProjectAssignment.client_id == user.id)))
    return query.where(False)


def find_project(db, user, project_id):
    return db.scalar(select(Project).where(Project.id == project_id, Project.id.in_(visible_projects(user))))


def page(db, project_id, before, limit):
    query = select(ProjectMessage).where(ProjectMessage.project_id == project_id)
    if before:
        query = query.where(ProjectMessage.id < before)
    return db.scalars(query.order_by(ProjectMessage.id.desc()).limit(limit)).all()


def people(db, ids):
    return {person.id: person for person in db.scalars(select(User).where(User.id.in_(ids)))} if ids else {}


def find_request(db, project_id, user_id, request_id):
    # A locking read also sees a row another request committed a moment ago.
    return db.scalar(select(ProjectMessage).where(ProjectMessage.project_id == project_id,
        ProjectMessage.sender_user_id == user_id, ProjectMessage.request_id == request_id).with_for_update())


def newest_through(db, project_id, through_id):
    return db.scalar(select(func.max(ProjectMessage.id)).where(
        ProjectMessage.project_id == project_id, ProjectMessage.id <= through_id))


def read_row(db, project_id, user_id):
    return db.scalar(select(ProjectMessageRead).where(ProjectMessageRead.project_id == project_id,
        ProjectMessageRead.user_id == user_id).with_for_update().execution_options(populate_existing=True))


def unread(db, user):
    """(project id, project name, unread count, newest unread message) for every project at once."""
    counted = (select(ProjectMessage.project_id, func.count().label('unread'), func.max(ProjectMessage.id).label('latest'))
        .outerjoin(ProjectMessageRead, and_(ProjectMessageRead.project_id == ProjectMessage.project_id,
                                            ProjectMessageRead.user_id == user.id))
        .where(ProjectMessage.project_id.in_(visible_projects(user)), ProjectMessage.sender_user_id != user.id,
               ProjectMessage.id > func.coalesce(ProjectMessageRead.last_read_message_id, 0))
        .group_by(ProjectMessage.project_id).subquery())
    return db.execute(select(Project.id, Project.name, counted.c.unread, ProjectMessage)
        .join(counted, counted.c.project_id == Project.id).join(ProjectMessage, ProjectMessage.id == counted.c.latest)
        .order_by(counted.c.latest.desc())).all()
