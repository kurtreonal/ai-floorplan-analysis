"""People who asked for an account: with Google (ticket T2.1) or with the form (ticket U3).

An unknown Google identity leaves one pending request (matched by provider + subject,
never email). A form leaves one once its email address is proven: provider "form", and the
registration id as the subject. An Admin activates a request, which creates a managed CLIENT
account, or rejects it.
"""
from datetime import datetime

from sqlalchemy import JSON, BigInteger, DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class AccountSignupRequest(Base):
    __tablename__ = 'account_signup_requests'
    __table_args__ = (UniqueConstraint('provider', 'subject', name='uq_account_signup_identity'),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    provider: Mapped[str] = mapped_column(String(64))
    subject: Mapped[str] = mapped_column(String(255, collation='utf8mb4_bin'))
    email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default='pending')  # pending | activated | rejected
    user_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('users.id'), nullable=True)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('users.id'), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class AccountRegistration(Base):
    """What someone typed in the form, kept only until an Admin decides. Never the password itself."""
    __tablename__ = 'account_registrations'
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    email: Mapped[str] = mapped_column(String(320), index=True)
    password_hash: Mapped[str] = mapped_column(String(512))
    details: Mapped[dict] = mapped_column(JSON)  # name, phone number and location, as in users.profile_details
    code_digest: Mapped[str] = mapped_column(String(64))
    code_expires_at: Mapped[datetime] = mapped_column(DateTime)
    code_attempts: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
