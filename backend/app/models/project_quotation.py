"""Project quotations (panel item S13; ticket T3.3).

The Admin writes a quotation by hand when the Client first visits or talks with VED, before
a Designer is assigned or an estimate exists. Rows are never edited: each change is a new
version. A version reaches the Client only once published. Ticket T3.4 adds versions whose
source is the finalized bid (user decision, 21 December 2026).
"""
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Date, DateTime, ForeignKey, Integer, Numeric, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ProjectQuotation(Base):
    __tablename__ = 'project_quotations'
    __table_args__ = (UniqueConstraint('project_id', 'version', name='uq_project_quotation_version'),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('projects.id'), index=True)
    version: Mapped[int] = mapped_column(Integer)
    scope_summary: Mapped[str] = mapped_column(String(2000))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(String(3))
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    source: Mapped[str] = mapped_column(String(24), default='manual')
    created_by: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    published_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    published_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('users.id'), nullable=True)
