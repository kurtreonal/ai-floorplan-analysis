from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base
from app.models.floor_plan_interpretation_review import LongText


class ReviewWorkingCopy(Base):
    """What a Designer changed on a plan and did not save yet. Private to them, and never counted or shown to anyone else."""
    __tablename__ = "review_working_copies"
    __table_args__ = (UniqueConstraint("interpretation_run_id", "user_id", name="uq_review_working_copies_run_user"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    interpretation_run_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("floor_plan_interpretation_runs.id"), nullable=False)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id"), nullable=False, index=True)
    # The saved version the changes were made on; 0 while the plan has none.
    base_revision_number: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    draft_json: Mapped[str] = mapped_column(LongText, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
