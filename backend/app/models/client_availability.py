"""Times a Client is free for a project (panel items S5, S6; ticket T5.2)."""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ClientAvailabilitySlot(Base):
    """Local wall-clock times without a zone, like ``site_visits``. A slot belongs to the Client
    who entered it, so it stops counting if the project moves to another Client."""
    __tablename__ = 'client_availability_slots'
    __table_args__ = (Index('ix_client_availability_project_ends', 'project_id', 'ends_at'),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    client_user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'), index=True)
    project_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('projects.id'))
    starts_at: Mapped[datetime] = mapped_column(DateTime)
    ends_at: Mapped[datetime] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
