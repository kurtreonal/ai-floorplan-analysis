"""Project workflow stage history (panel item S4). The latest row is the current stage."""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ProjectWorkflowEvent(Base):
    __tablename__ = 'project_workflow_events'
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('projects.id'), index=True)
    stage: Mapped[str] = mapped_column(String(32))
    actor_user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'))
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
