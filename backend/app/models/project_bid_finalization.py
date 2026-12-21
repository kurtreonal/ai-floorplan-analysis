"""Finalized bids (panel items S22-S24; ticket T3.4).

An Admin finalizes the bid from the Admin-approved BOM. The material total, the add-on,
labor and markup rates in use, the floor area and every amount are captured, so a later
change to the shared rates never alters a finalization. Rows are never edited; finalizing
again adds a row. Each finalization also saves its grand total as a quotation version.
"""
from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, DateTime, ForeignKey, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ProjectBidFinalization(Base):
    __tablename__ = 'project_bid_finalizations'
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('projects.id'), index=True)
    # The approved BOM used: its DRAFT_BOM_PUBLISHED activity id (the publication id).
    publication_id: Mapped[int] = mapped_column(BigInteger, ForeignKey('admin_activity.id'))
    currency: Mapped[str] = mapped_column(String(3))
    material_total: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    extra_charge_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    extra_charge_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    labor_rate: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    labor_basis: Mapped[str] = mapped_column(String(32))
    floor_area_square_meters: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    labor_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    markup_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2))
    markup_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    grand_total: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    quotation_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey('project_quotations.id'), nullable=True)
    finalized_by: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'))
    finalized_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
