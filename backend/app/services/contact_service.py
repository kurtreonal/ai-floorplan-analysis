"""Account-scoped conversations; visitor requests stay in the shared Admin inbox."""
import threading
import time

from fastapi import HTTPException
from app.models import User

from app.repositories import contact_repository as repository
from app.services.activity_log import record

_attempts = {}
_lock = threading.Lock()


def limit(request, user=None):
    now = time.monotonic()
    key = ('user', user.id) if user else ('ip', request.client.host if request.client else 'unknown')
    maximum = 60 if user and user.role.name == 'ADMIN' else 5
    with _lock:
        for identity in list(_attempts):
            if now - _attempts[identity][0] > 3600:
                del _attempts[identity]
        start, count = _attempts.get(key, (now, 0))
        if count >= maximum or (key not in _attempts and len(_attempts) >= 10000):
            raise HTTPException(429, f'You can send up to {maximum} messages per hour. Please try again later.')
        _attempts[key] = (start, count + 1)


def document(db, row):
    recipient = db.get(User, row.recipient_id) if row.recipient_id else None
    return {**{name: getattr(row, name) for name in ('id', 'sender_id', 'sender_name', 'sender_email', 'source', 'subject', 'message', 'created_at')},
            'recipient_id': row.recipient_id, 'recipient_name': (recipient.display_name or recipient.email or 'VED user') if recipient else 'VED Admin',
            'recipient_email': recipient.email if recipient else None}


def root_message(db, identity, user):
    root = repository.find(db, identity)
    if root is not None and root.thread_id is not None:
        root = repository.find(db, root.thread_id)
    if root is None:
        raise HTTPException(404, 'Message not found.')
    shared = user.role.name == 'ADMIN' and root.recipient_id is None and root.source in ('landing', 'client', 'designer')
    if root.sender_id != user.id and root.recipient_id != user.id and not shared:
        raise HTTPException(404, 'Message not found.')
    return root


def recipients(db, user, query):
    return [dict(id=person.id, name=person.display_name or person.email or 'VED user', email=person.email, role=person.role.name)
            for person in repository.recipients(db, user, query.strip())]


def submit(db, request, data, user=None):
    if data.website:
        raise HTTPException(422, 'The message could not be submitted.')
    recipient_id = getattr(data, 'recipient_id', None)
    recipient = None
    if user and user.role.name == 'ADMIN':
        recipient = repository.active_recipient(db, recipient_id) if recipient_id else None
        if recipient is None or recipient.id == user.id:
            raise HTTPException(422, 'Choose another available VED user as the recipient.')
    elif recipient_id is not None:
        raise HTTPException(403, 'Only Admin can choose a message recipient.')
    limit(request, user)
    row = repository.add(db, sender_id=user.id if user else None, recipient_id=recipient.id if recipient else None,
        sender_name=(user.display_name or user.email or 'VED user') if user else data.name,
        sender_email=(user.email or '') if user else data.email,
        source=user.role.name.lower() if user else 'landing', subject=data.subject, message=data.message)
    if user:
        record(db, user, 'CONTACT_SENT', 'contact', row.id, f'Sent a message to {recipient.display_name or recipient.email}.' if recipient else 'Sent a message to Admin.')
    db.commit()
    return {'id': row.id, 'message': f'Message delivered to {recipient.display_name or recipient.email}.' if recipient else 'Your message was delivered to the Admin inbox.'}


def listing(db, user, before=None, folder='inbox'):
    rows = repository.list_messages(db, user=user, before=before, folder=folder)
    items = []
    for root, latest_id, unread in rows[:30]:
        last = repository.find(db, latest_id)
        item = document(db, root)
        legacy_reply = root.reply if latest_id == root.id else None
        item.update(is_read=not unread, preview=' '.join((legacy_reply or last.message).split())[:200],
                    updated_at=last.created_at if not legacy_reply else root.replied_at or root.created_at,
                    correspondent_name=item['recipient_name'] if root.sender_id == user.id else root.sender_name)
        items.append(item)
    return dict(items=items, next_before=rows[29][1] if len(rows) > 30 else None, unread=repository.unread_count(db, user))


def detail(db, user, identity):
    root = root_message(db, identity, user)
    messages = []
    for row in repository.conversation(db, root.id):
        messages.append(document(db, row))
        if row.id == root.id and root.reply:
            author = db.get(User, root.replied_by) if root.replied_by else None
            messages.append(dict(id=f'legacy-{root.id}', sender_id=root.replied_by,
                sender_name=(author.display_name or author.email) if author else 'Admin', sender_email=author.email if author else None,
                recipient_name=root.sender_name, recipient_email=root.sender_email, message=root.reply,
                created_at=root.replied_at, source='admin'))
    return {**document(db, root), 'messages': messages, 'can_reply': root.sender_id is not None}


def mark_read(db, user, identity):
    root = root_message(db, identity, user)
    for row in repository.conversation(db, root.id):
        if row.recipient_id == user.id or (user.role.name == 'ADMIN' and row.recipient_id is None and row.source in ('client', 'designer', 'landing')):
            row.is_read = True
    db.commit()
    return detail(db, user, root.id)


def reply(db, user, identity, message, request):
    root = root_message(db, identity, user)
    if root.sender_id is None:
        raise HTTPException(409, 'This visitor has no VED account. Use their contact email to reply.')
    recipient_id = root.recipient_id if root.sender_id == user.id else root.sender_id
    recipient = repository.active_recipient(db, recipient_id) if recipient_id else None
    if recipient_id and recipient is None:
        raise HTTPException(409, 'This recipient no longer has access to VED.')
    limit(request, user)
    repository.add(db, sender_id=user.id, sender_name=user.display_name or user.email or 'VED user', sender_email=user.email or '',
        recipient_id=recipient_id, thread_id=root.id, source=user.role.name.lower(), subject=root.subject, message=message)
    record(db, user, 'CONTACT_REPLIED', 'contact', root.id, 'Replied to a VED conversation.')
    db.commit()
    return detail(db, user, root.id)
