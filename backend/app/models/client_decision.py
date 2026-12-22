"""What the Client approved or rejected (panel items S10, S12; ticket T4.1).

Proof of agreement: who decided on which published version, and when. Rows are never
edited or deleted, and the unique key allows one decision per version.
"""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ClientDecision(Base):
    __tablename__ = 'client_decisions'
    __table_args__ = (UniqueConstraint('project_id', 'subject_type', 'subject_id', 'subject_version',
                                       name='uq_client_decision_subject'),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('projects.id'), index=True)
    # 'publication' (the approved plan and its BOM) or 'quotation'; T2.2 adds 'process_terms'.
    subject_type: Mapped[str] = mapped_column(String(24))
    subject_id: Mapped[int] = mapped_column(BigInteger)
    subject_version: Mapped[int] = mapped_column(BigInteger)
    decision: Mapped[str] = mapped_column(String(16))
    reason: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    decided_by: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'))
    decided_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
