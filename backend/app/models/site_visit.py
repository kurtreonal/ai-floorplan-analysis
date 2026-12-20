"""Site visits to a project's location (panel items S21, S6; ticket T3.2).

Scheduled by the Admin or the assigned Designer, always for a future time. A visit moves
from scheduled to completed (once it has started) or cancelled, never back.
"""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class SiteVisit(Base):
    __tablename__ = 'site_visits'
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('projects.id'), index=True)
    scheduled_start: Mapped[datetime] = mapped_column(DateTime)
    scheduled_end: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(16), default='scheduled')
    notes: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    scheduled_by: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'))
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('users.id'), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())
