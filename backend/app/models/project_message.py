"""Messages between a project's Client, Admin and assigned Designer (panel item S5; ticket T5.1)."""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ProjectMessage(Base):
    """Append-only: a message is never edited or deleted."""
    __tablename__ = 'project_messages'
    __table_args__ = (
        # The page sends one request_id per message, so a double click or a retry posts once.
        UniqueConstraint('project_id', 'sender_user_id', 'request_id', name='uq_project_message_request'),
        Index('ix_project_messages_project_id_id', 'project_id', 'id'),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('projects.id'))
    sender_user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'), index=True)
    request_id: Mapped[str] = mapped_column(String(36))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class ProjectMessageRead(Base):
    """The last message each person has read in a project. A project has three or more readers
    (every Admin counts), so one read time on the message could not say who read it."""
    __tablename__ = 'project_message_reads'
    project_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('projects.id'), primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'), primary_key=True)
    last_read_message_id: Mapped[int] = mapped_column(BigInteger)
    read_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())
