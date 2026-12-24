"""One list of every conversation a person takes part in (redesign, 24 December 2026)."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class Conversation(BaseModel):
    """`kind` and `id` say where to open it: a project's messages, or a message to VED's inbox."""
    kind: Literal['project', 'contact']
    id: int
    title: str
    preview: str
    updated_at: datetime
    unread: int
    # Who wrote the newest message; `last_mine` lets the page say "You".
    last_sender_name: str
    last_mine: bool
    # A project's Client and assigned Designer. Null for a contact conversation.
    client_name: str | None = None
    designer_name: str | None = None
    # The other person in a contact conversation. Null for a project.
    with_name: str | None = None
    with_role: Literal['ADMIN', 'DESIGNER', 'CLIENT', 'VISITOR'] | None = None


class ConversationList(BaseModel):
    items: list[Conversation]
    # Unread messages in every conversation, not only the ones listed here.
    unread: int
    # Send it back as `before` for the next page; null on the last one.
    next_before: str | None
