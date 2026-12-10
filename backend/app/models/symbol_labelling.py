"""Reviewed symbol-labelling sets (answer keys for detector evaluation/training).

Labels are human truth only after the assigned VED AI Dataset Approver approves
a complete revision (AGENTS.md section 12). Revisions are append-only.
"""
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.mysql import LONGTEXT
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


LongText = Text().with_variant(LONGTEXT(), "mysql")


class LabellingSet(Base):
    __tablename__ = "labelling_sets"
    __table_args__ = (
        UniqueConstraint("name", name="uq_labelling_sets_name"),
        CheckConstraint(
            "purpose IN ('sealed_test', 'validation', 'training')",
            name="ck_labelling_sets_purpose",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    purpose: Mapped[str] = mapped_column(String(16, collation="ascii_bin"), nullable=False)
    split_record_sha256: Mapped[str | None] = mapped_column(
        String(64, collation="ascii_bin"), nullable=True
    )
    created_by_user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )


class LabellingPage(Base):
    __tablename__ = "labelling_pages"
    __table_args__ = (
        UniqueConstraint("set_id", "source_sha256", name="uq_labelling_pages_set_source"),
        CheckConstraint(
            "page_kind IN ('layout', 'legend')", name="ck_labelling_pages_kind"
        ),
        CheckConstraint(
            "width > 0 AND height > 0", name="ck_labelling_pages_dimensions"
        ),
        CheckConstraint(
            "(approved_revision_id IS NULL AND approved_by_user_id IS NULL "
            "AND approved_at IS NULL) OR (approved_revision_id IS NOT NULL "
            "AND approved_by_user_id IS NOT NULL AND approved_at IS NOT NULL)",
            name="ck_labelling_pages_approval_state",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    set_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("labelling_sets.id"), nullable=False, index=True
    )
    page_kind: Mapped[str] = mapped_column(String(8, collation="ascii_bin"), nullable=False)
    project_group: Mapped[str] = mapped_column(String(64), nullable=False)
    source_sha256: Mapped[str] = mapped_column(String(64, collation="ascii_bin"), nullable=False)
    storage_reference: Mapped[str] = mapped_column(String(255), nullable=False)
    media_type: Mapped[str] = mapped_column(String(16, collation="ascii_bin"), nullable=False)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False)
    # Plain id (no FK) to avoid a page<->revision cycle; the service checks it.
    approved_revision_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    approved_by_user_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id"), nullable=True, index=True
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class LabellingRevision(Base):
    __tablename__ = "labelling_revisions"
    __table_args__ = (
        UniqueConstraint("page_id", "revision_number", name="uq_labelling_revisions_number"),
        CheckConstraint("revision_number > 0", name="ck_labelling_revisions_number"),
        CheckConstraint("annotation_count >= 0", name="ck_labelling_revisions_count"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    page_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("labelling_pages.id"), nullable=False, index=True
    )
    revision_number: Mapped[int] = mapped_column(Integer, nullable=False)
    author_user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id"), nullable=False, index=True
    )
    marked_complete: Mapped[bool] = mapped_column(Boolean, nullable=False)
    annotation_count: Mapped[int] = mapped_column(Integer, nullable=False)
    payload_sha256: Mapped[str] = mapped_column(String(64, collation="ascii_bin"), nullable=False)
    annotations_json: Mapped[str] = mapped_column(LongText, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )
