from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import LabellingPage, LabellingRevision, LabellingSet, SymbolLegend


def list_sets(session: Session) -> list[LabellingSet]:
    return list(session.scalars(select(LabellingSet).order_by(LabellingSet.id)))


def get_set(session: Session, set_id: int) -> LabellingSet | None:
    return session.get(LabellingSet, set_id)


def find_set_by_name(session: Session, name: str) -> LabellingSet | None:
    return session.scalar(select(LabellingSet).where(LabellingSet.name == name))


def list_pages(session: Session, set_id: int) -> list[LabellingPage]:
    return list(session.scalars(
        select(LabellingPage).where(LabellingPage.set_id == set_id)
        .order_by(LabellingPage.display_order, LabellingPage.id)
    ))


def find_page_by_source(session: Session, set_id: int, source_sha256: str) -> LabellingPage | None:
    return session.scalar(select(LabellingPage).where(
        LabellingPage.set_id == set_id, LabellingPage.source_sha256 == source_sha256))


def next_display_order(session: Session, set_id: int) -> int:
    current = session.scalar(select(func.max(LabellingPage.display_order)).where(LabellingPage.set_id == set_id))
    return (current or 0) + 1


def get_page(session: Session, page_id: int, *, for_update: bool = False) -> LabellingPage | None:
    statement = select(LabellingPage).where(LabellingPage.id == page_id)
    if for_update:
        statement = statement.with_for_update()
    return session.scalar(statement)


def latest_revisions(session: Session, page_ids: list[int]) -> dict[int, LabellingRevision]:
    if not page_ids:
        return {}
    newest = (
        select(LabellingRevision.page_id, func.max(LabellingRevision.revision_number).label("number"))
        .where(LabellingRevision.page_id.in_(page_ids))
        .group_by(LabellingRevision.page_id)
        .subquery()
    )
    rows = session.scalars(
        select(LabellingRevision).join(
            newest,
            (LabellingRevision.page_id == newest.c.page_id)
            & (LabellingRevision.revision_number == newest.c.number),
        )
    )
    return {row.page_id: row for row in rows}


def get_revision(session: Session, revision_id: int) -> LabellingRevision | None:
    return session.get(LabellingRevision, revision_id)


def existing_legend_ids(session: Session, legend_ids: set[int]) -> set[int]:
    if not legend_ids:
        return set()
    return set(session.scalars(select(SymbolLegend.id).where(SymbolLegend.id.in_(legend_ids))))


def canonical_legend_ids(session: Session) -> dict[int, int]:
    """Every catalog id -> its canonical id (identical names are one symbol)."""
    from app.services.legend_identity import canonical_ids
    return canonical_ids(session.scalars(select(SymbolLegend)))


def legends_by_id(session: Session, legend_ids: set[int]) -> dict[int, SymbolLegend]:
    if not legend_ids:
        return {}
    return {row.id: row for row in session.scalars(
        select(SymbolLegend).where(SymbolLegend.id.in_(legend_ids)))}


def add_and_flush(session: Session, record):
    session.add(record)
    session.flush()
    return record
