"""One list of every conversation a person takes part in (redesign, 24 December 2026).

It joins the project conversations (T5.1) and the messages to VED's inbox, newest first.
Reading, replying and marking as read stay with those two services.
"""
from datetime import datetime

from fastapi import HTTPException

from app.repositories import contact_repository, project_message_repository
from app.repositories import conversation_repository as repository
from app.services.project_message_service import _name, _ready

PAGE = 30


def _cursor(value):
    """The time, kind and id of the last conversation on the page before."""
    if value is None:
        return None
    try:
        at, kind, identity = value.split('~')
        if kind not in (repository.PROJECT, repository.CONTACT):
            raise ValueError(kind)
        return datetime.fromisoformat(at).replace(tzinfo=None), kind, int(identity)
    except ValueError:
        raise HTTPException(422, 'Reload the conversations and try again.') from None


def _preview(text):
    return ' '.join(text.split())[:200]


def _project_items(db, user, rows, unread):
    owners = repository.clients(db, [project.id for project, *_ in rows])
    people = repository.people(db, {*owners.values(), *(project.owner_id for project, *_ in rows),
                                    *(message.sender_user_id for _, message, _ in rows)})
    for project, message, at in rows:
        client, designer, sender = (people.get(key) for key in (owners.get(project.id), project.owner_id, message.sender_user_id))
        yield {'kind': repository.PROJECT, 'id': project.id, 'title': project.name, 'preview': _preview(message.body),
               'updated_at': at, 'unread': unread.get(project.id, 0),
               'last_sender_name': _name(sender) if sender else 'Removed user', 'last_mine': message.sender_user_id == user.id,
               'client_name': _name(client) if client else None,
               # A new request is owned by the reviewing Admin until a Designer is assigned.
               'designer_name': _name(designer) if designer and designer.role.name == 'DESIGNER' else None}


def _contact_items(db, user, rows, unread):
    people = repository.people(db, {key for root, *_ in rows for key in (root.recipient_id, root.replied_by) if key})
    for root, last, at in rows:
        old_reply = root.reply if last.id == root.id else None
        author = people.get(root.replied_by)
        recipient = people.get(root.recipient_id)
        if root.sender_id == user.id:
            other = (_name(recipient), recipient.role.name) if recipient else ('VED Admin', 'ADMIN')
        else:
            other = (root.sender_name, 'VISITOR' if root.source == 'landing' else root.source.upper())
        yield {'kind': repository.CONTACT, 'id': root.id, 'title': root.subject, 'preview': _preview(old_reply or last.message),
               'updated_at': at, 'unread': unread.get(root.id, 0),
               'last_sender_name': (_name(author) if author else 'VED Admin') if old_reply else last.sender_name,
               'last_mine': (root.replied_by if old_reply else last.sender_id) == user.id,
               'with_name': other[0], 'with_role': other[1]}


def listing(db, user, *, before=None, kind=None):
    cursor = _cursor(before)
    ready = _ready(db)
    in_projects = {identity: count for identity, _, count, _ in project_message_repository.unread(db, user)} if ready else {}
    in_contacts = contact_repository.unread_threads(db, user)
    items = []
    if ready and kind != repository.CONTACT:
        items += _project_items(db, user, repository.projects(db, user, cursor, PAGE + 1), in_projects)
    if kind != repository.PROJECT:
        items += _contact_items(db, user, repository.contacts(db, user, cursor, PAGE + 1), in_contacts)
    # The same order as the cursor: newest first, then projects after contacts, then the highest id.
    items.sort(key=lambda item: item['id'], reverse=True)
    items.sort(key=lambda item: item['kind'])
    items.sort(key=lambda item: item['updated_at'], reverse=True)
    shown = items[:PAGE]
    last = shown[-1] if len(items) > PAGE else None
    return {'items': shown, 'unread': sum(in_projects.values()) + sum(in_contacts.values()),
            'next_before': f"{last['updated_at'].isoformat()}~{last['kind']}~{last['id']}" if last else None}
