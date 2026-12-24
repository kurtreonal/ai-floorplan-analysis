from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.orm import aliased, joinedload

from app.models.contact_message import ContactMessage
from app.models import User
from app.models.client_workflow import AccountAccess
from app.models.role import Role


def incoming(message, user):
    direct = message.recipient_id == user.id
    if user.role.name == 'ADMIN':
        return or_(direct, and_(message.recipient_id.is_(None), message.source.in_(('landing', 'client', 'designer'))))
    return direct


def visible(message, user):
    return or_(message.sender_id == user.id, incoming(message, user))


def list_messages(db, *, user, before=None, folder='inbox'):
    child = aliased(ContactMessage)
    latest = select(func.coalesce(ContactMessage.thread_id, ContactMessage.id).label('root_id'),
                    func.max(ContactMessage.id).label('latest_id')).group_by(func.coalesce(ContactMessage.thread_id, ContactMessage.id)).subquery()
    unread = or_(and_(incoming(ContactMessage, user), ContactMessage.is_read.is_(False)),
        exists(select(child.id).where(child.thread_id == ContactMessage.id, incoming(child, user), child.is_read.is_(False))))
    query = select(ContactMessage, latest.c.latest_id, unread.label('unread')).join(latest, latest.c.root_id == ContactMessage.id)
    query = query.where(ContactMessage.thread_id.is_(None), visible(ContactMessage, user))
    if folder == 'sent':
        query = query.where(or_(ContactMessage.sender_id == user.id, ContactMessage.replied_by == user.id,
            exists(select(child.id).where(child.thread_id == ContactMessage.id, child.sender_id == user.id))))
    else:
        query = query.where(or_(incoming(ContactMessage, user),
            and_(ContactMessage.sender_id == user.id, ContactMessage.reply.is_not(None)),
            exists(select(child.id).where(child.thread_id == ContactMessage.id, incoming(child, user)))))
    if before is not None:
        query = query.where(latest.c.latest_id < before)
    return list(db.execute(query.order_by(latest.c.latest_id.desc()).limit(31)))


def unread_threads(db, user):
    """{conversation id: unread messages in it} for every conversation with something unread."""
    roots = select(ContactMessage.id).where(ContactMessage.thread_id.is_(None), visible(ContactMessage, user))
    root_id = func.coalesce(ContactMessage.thread_id, ContactMessage.id)
    return dict(db.execute(select(root_id, func.count()).where(ContactMessage.is_read.is_(False),
        incoming(ContactMessage, user), root_id.in_(roots)).group_by(root_id)).all())


def unread_count(db, user):
    return len(unread_threads(db, user))


def conversation(db, identity):
    return list(db.scalars(select(ContactMessage).where(or_(ContactMessage.id == identity, ContactMessage.thread_id == identity)).order_by(ContactMessage.id)))


def active_users(query=None):
    statement = select(User).join(Role, User.role_id == Role.id).outerjoin(AccountAccess, AccountAccess.user_id == User.id)
    statement = statement.where(Role.name.in_(('ADMIN', 'DESIGNER', 'CLIENT')), or_(AccountAccess.user_id.is_(None), AccountAccess.disabled.is_(False)))
    if query:
        statement = statement.where(or_(User.display_name.contains(query, autoescape=True), User.email.contains(query, autoescape=True)))
    return statement.options(joinedload(User.role))


def recipients(db, user, query):
    return list(db.scalars(active_users(query).where(User.id != user.id).order_by(User.display_name, User.id).limit(25)))


def active_recipient(db, identity):
    return db.scalar(active_users().where(User.id == identity).with_for_update())


def find(db, identity):
    return db.get(ContactMessage, identity)


def add(db, **values):
    message = ContactMessage(**values)
    db.add(message)
    db.flush()
    return message
