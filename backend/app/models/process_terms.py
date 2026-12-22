"""The process and terms text a Client agrees to before a request (panel items S7, S12; ticket T2.2).

Saved text is proof of what was agreed, so rows are never edited or deleted: each Admin
change is a new version. The agreement itself is a ``client_decisions`` row.
"""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ProcessTerms(Base):
    __tablename__ = 'process_terms'
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    version: Mapped[int] = mapped_column(Integer, unique=True)
    body: Mapped[str] = mapped_column(Text)
    created_by: Mapped[int] = mapped_column(BigInteger, ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
