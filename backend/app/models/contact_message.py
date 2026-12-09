"""Contact requests are separate from project records and public identities."""
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ContactMessage(Base):
    __tablename__ = 'contact_messages'

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    sender_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('users.id'), nullable=True, index=True)
    recipient_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('users.id', name='fk_contact_messages_recipient_id', ondelete='SET NULL'), nullable=True, index=True)
    thread_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('contact_messages.id', name='fk_contact_messages_thread_id', ondelete='RESTRICT'), nullable=True, index=True)
    sender_name: Mapped[str] = mapped_column(String(255))
    sender_email: Mapped[str] = mapped_column(String(320))
    source: Mapped[str] = mapped_column(String(16))
    subject: Mapped[str] = mapped_column(String(120))
    message: Mapped[str] = mapped_column(Text)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    replied_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('users.id'), nullable=True)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
