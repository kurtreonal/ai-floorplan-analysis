"""Versioned AI device-placement rule sets (panel item S25, ticket T1.4).

Each save is a new immutable version; exactly one version is active. Earlier versions
stay readable, so proposals made under them can always be explained.
"""
from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, ForeignKey, Integer, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class PlacementRuleSet(Base):
    __tablename__ = 'placement_rule_sets'
    __table_args__ = (UniqueConstraint('active_marker', name='uq_placement_rule_sets_active_marker'),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    version: Mapped[int] = mapped_column(Integer, unique=True)
    rules: Mapped[list] = mapped_column(JSON)
    created_by_user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    # TRUE on the active version, NULL on all others (the unique index allows many NULLs).
    active_marker: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
