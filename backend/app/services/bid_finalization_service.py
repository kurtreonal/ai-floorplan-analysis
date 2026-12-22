"""Bid finalization with labor and markup (panel items S22-S24; ticket T3.4).

Bid order (owner answers Q4, Q7): the approved BOM's material total, plus the add-on
percentage of materials, plus labor (rate x the floor area the Admin enters), then markup
on that subtotal. The rates come from the Admin's shared defaults and are captured; none
is ever assumed. User decisions, 21 December 2026: an approved BOM with unpriced or
unmeasured rows can't be finalized, and any project with an Admin-approved BOM can be
finalized (the stage moves to bid_finalized only where the workflow allows it).
"""
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException
from sqlalchemy import inspect, select

from app.models import Project, User
from app.models.project_bid_finalization import ProjectBidFinalization
from app.services.activity_log import record

CENT = Decimal('0.01')
LABOR_BASIS = 'per_square_meter'
RATE_NAMES = {'labor_rate_per_square_meter': 'labor rate per m²', 'extra_charge_percent': 'extra charges %',
              'markup_percent': 'markup %'}
AMOUNTS = ('material_total', 'extra_charge_percent', 'extra_charge_amount', 'labor_rate', 'floor_area_square_meters',
           'labor_amount', 'subtotal', 'markup_percent', 'markup_amount', 'grand_total')


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _table_ready(db):
    key = ('table', ProjectBidFinalization.__tablename__)
    if key not in db.info:
        db.info[key] = inspect(db.connection()).has_table(ProjectBidFinalization.__tablename__)
    return db.info[key]


def response(db, row):
    actor = db.get(User, row.finalized_by)
    return {'id': row.id, 'project_id': row.project_id, 'publication_id': row.publication_id, 'currency': row.currency,
            **{key: str(getattr(row, key)) for key in AMOUNTS}, 'labor_basis': row.labor_basis,
            'quotation_id': row.quotation_id, 'finalized_by_name': getattr(actor, 'display_name', None),
            'finalized_at': row.finalized_at.isoformat() if row.finalized_at else None}


def _approved_bom(db, project_id):
    """The Admin-approved BOM as the Client sees it, with what still keeps it incomplete."""
    from app.services.approved_bom_publication import latest
    document = latest(db, project_id, verify_approvals=True)
    if not document:
        return None
    estimate = document.get('estimate') or {}
    return {'publication_id': document.get('publication_id'), 'published_at': document.get('published_at'),
            'total': estimate.get('total'), 'currency': estimate.get('currency'),
            'incomplete': bool(estimate.get('incomplete'))}


def _finalizations(db, project_id):
    return db.scalars(select(ProjectBidFinalization).where(ProjectBidFinalization.project_id == project_id)
                      .order_by(ProjectBidFinalization.id.desc())).all() if _table_ready(db) else []


def _current(rows, bom):
    """Finalizations of the approved BOM the Client sees now, newest first.

    A price refresh that changes a price, another approved plan or a returned plan replaces that
    BOM or withdraws it. Bids made from the old one stay in the history but no longer apply.
    """
    return [row for row in rows if bom and row.publication_id == bom['publication_id']]


def is_current(db, project_id, quotation_id):
    """Whether this quotation version was finalized from the current approved BOM."""
    rows = _current(_finalizations(db, project_id), _approved_bom(db, project_id))
    return any(row.quotation_id == quotation_id for row in rows)


def state(db, project):
    """What the Admin needs before finalizing: the approved BOM, and every past finalization."""
    rows, bom = _finalizations(db, project.id), _approved_bom(db, project.id)
    current = _current(rows, bom)
    return {'approved_bom': bom, 'finalizations': [response(db, row) for row in rows],
            'current_finalization_id': current[0].id if current else None}


def finalize(db, actor, project, data):
    if not _table_ready(db):
        raise HTTPException(503, 'Admin must finish the bid-finalization database setup first.')
    db.scalar(select(Project.id).where(Project.id == project.id).with_for_update())
    bom = _approved_bom(db, project.id)
    if bom is None:
        raise HTTPException(422, 'Approve a Designer proposal first; the bid is finalized from its approved BOM.')
    if bom['incomplete']:
        raise HTTPException(422, 'The approved BOM still has unpriced or unmeasured rows. Price or measure them '
                                 'and approve the proposal again before finalizing the bid.')
    if not bom['currency'] or bom['total'] is None:
        raise HTTPException(422, 'The approved BOM uses more than one currency, so it has no single material total.')
    from app.services.application_defaults_service import effective
    rates = effective(db)
    missing = [name for key, name in RATE_NAMES.items() if rates.get(key) is None]
    if missing:
        raise HTTPException(422, f"Set the {', '.join(missing)} in Admin settings before finalizing the bid.")

    materials = _cents(bom['total'])
    labor_rate = Decimal(rates['labor_rate_per_square_meter'])
    extra_percent = Decimal(rates['extra_charge_percent'])
    markup_percent = Decimal(rates['markup_percent'])
    area = _cents(data.floor_area_square_meters)
    extra = _cents(materials * extra_percent / 100)
    labor = _cents(labor_rate * area)
    subtotal = materials + extra + labor
    markup = _cents(subtotal * markup_percent / 100)
    grand_total = subtotal + markup

    from app.services.quotation_service import BID_SCOPE_SUMMARY, BID_SOURCE, add_version
    currency = bom['currency']
    quotation = add_version(db, actor, project.id, scope_summary=BID_SCOPE_SUMMARY, amount=grand_total,
                            currency=currency, source=BID_SOURCE)
    row = ProjectBidFinalization(project_id=project.id, publication_id=bom['publication_id'], currency=currency,
                                 material_total=materials, extra_charge_percent=extra_percent, extra_charge_amount=extra,
                                 labor_rate=labor_rate, labor_basis=LABOR_BASIS, floor_area_square_meters=area,
                                 labor_amount=labor, subtotal=subtotal, markup_percent=markup_percent,
                                 markup_amount=markup, grand_total=grand_total, quotation_id=quotation.id,
                                 finalized_by=actor.id)
    db.add(row)
    db.flush()
    record(db, actor, 'BID_FINALIZED', 'project', project.id,
           f'Finalized the bid at {currency} {grand_total:,.2f} (quotation version {quotation.version}).')
    from app.services import project_workflow_service as workflow
    if 'bid_finalized' in workflow.TRANSITIONS.get(workflow.current_stage(db, project.id), ()):
        workflow.record(db, project.id, 'bid_finalized', actor, f'Bid finalized at {currency} {grand_total:,.2f}.')
    from app.services.client_decision_service import bid_reoffered
    bid_reoffered(db, project.id, actor, f'Bid finalized again at {currency} {grand_total:,.2f}.')
    db.commit()
    db.refresh(row)
    return response(db, row)


AMOUNTS_SHOWN = ('currency', 'material_total', 'extra_charge_amount', 'labor_amount', 'markup_amount', 'grand_total')


def summary(db, role, project_id):
    """Labor and markup for estimate documents and exports (T3.4b).

    Only finalizations of the current approved BOM count, so a final total never appears beside
    a BOM it was not made from. The Admin sees the newest with its rates; without one, a labelled,
    non-binding preview of the current rates, marked outdated if an earlier bid no longer applies.
    The Designer sees the newest one's amounts. The Client sees the amounts of the newest one
    whose quotation version is published. The labor rate, floor area and percentages stay
    Admin-only (user decision, 22 December 2026).
    """
    rows = _finalizations(db, project_id)
    current = _current(rows, _approved_bom(db, project_id)) if rows else []
    if role == 'CLIENT' and current:
        from app.models.project_quotation import ProjectQuotation
        published = set(db.scalars(select(ProjectQuotation.id).where(
            ProjectQuotation.id.in_([row.quotation_id for row in current]), ProjectQuotation.published_at.is_not(None))))
        current = [row for row in current if row.quotation_id in published]
    row = current[0] if current else None
    if row is None:
        if role != 'ADMIN':
            return None
        from app.services.application_defaults_service import effective
        rates = effective(db)
        return {'kind': 'preview', 'binding': False, **({'outdated': True} if rows else {}),
                **{key: None if rates.get(key) is None else str(_cents(rates[key])) for key in RATE_NAMES}}
    from app.services.client_decision_service import QUOTATION, by_subject
    shown = {'kind': 'finalized', 'binding': True,  # the decision is printed on the PDF (T4.2)
             'decision': by_subject(db, QUOTATION, [row.quotation_id]).get(row.quotation_id)}
    if role == 'ADMIN':
        return {**shown, **response(db, row)}
    return {**shown, **{key: str(getattr(row, key)) for key in AMOUNTS_SHOWN},
            'finalized_at': row.finalized_at.isoformat() if row.finalized_at else None}
