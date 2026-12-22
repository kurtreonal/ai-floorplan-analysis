"""Project quotations (panel item S13; ticket T3.3).

The Admin saves quotation versions by hand and publishes them; the assigned Designer reads
them; the Client sees published versions of their own project only. Publishing is not held
back by the site-visit gate, since S13 allows a quotation after a talk with VED (user
decision, 21 December 2026), except for a version made from the final bid: that one carries
the estimate, so it needs the visit and an approved BOM that is still current. The Client
accepts or rejects published versions in client_decision_service (T4.1).
"""
from datetime import date, datetime

from fastapi import HTTPException
from sqlalchemy import func, inspect, select

from app.models import Project, User
from app.models.project_quotation import ProjectQuotation
from app.services.activity_log import record

BID_SOURCE = 'bid_finalization'
# The only text ever shown for a final bid's version. The labor rate, floor area and
# percentages stay Admin-only (user decision, 22 December 2026).
BID_SCOPE_SUMMARY = 'Final bid from the approved BOM: materials, extra charges, labor and markup.'


def _table_ready(db):
    """project_quotations is additive (python -m app.core.schema); older databases may lack it."""
    key = ('table', ProjectQuotation.__tablename__)
    if key not in db.info:
        db.info[key] = inspect(db.connection()).has_table(ProjectQuotation.__tablename__)
    return db.info[key]


def _require_table(db):
    if not _table_ready(db):
        raise HTTPException(503, 'Admin must finish the quotation database setup before saving quotations.')


def _money(quotation):
    return f'{quotation.currency} {quotation.amount:,.2f}'


def client_response(quotation):
    # Bid versions saved before 22 December 2026 stored the rates in their text, and saved
    # versions are never rewritten, so the stored text of a bid version is not shown to anyone.
    scope = BID_SCOPE_SUMMARY if quotation.source == BID_SOURCE else quotation.scope_summary
    return {'id': quotation.id, 'version': quotation.version, 'scope_summary': scope,
            'amount': str(quotation.amount), 'currency': quotation.currency,
            'valid_until': quotation.valid_until.isoformat() if quotation.valid_until else None,
            'published_at': quotation.published_at.isoformat() if quotation.published_at else None}


def _client_copies(db, rows, newest_ids):
    """The Client's copies, with their decision or whether they can still decide (T4.1, T4.2)."""
    from app.services.client_decision_service import quotation_states
    states = quotation_states(db, rows, newest_ids)
    return [{**client_response(q), **states[q.id]} for q in rows]


def response(db, quotation):
    names = {uid: db.get(User, uid) for uid in {quotation.created_by, quotation.published_by} if uid}
    return {**client_response(quotation), 'source': quotation.source,
            'created_at': quotation.created_at.isoformat() if quotation.created_at else None,
            'created_by_name': getattr(names.get(quotation.created_by), 'display_name', None),
            'published_by_name': getattr(names.get(quotation.published_by), 'display_name', None)}


def _versions(db, project_id, *, published=False):
    query = select(ProjectQuotation).where(ProjectQuotation.project_id == project_id)
    if published:
        query = query.where(ProjectQuotation.published_at.is_not(None))
    return db.scalars(query.order_by(ProjectQuotation.version.desc())).all()


def quotations(db, project):
    """Every version, newest first (Admin and the assigned Designer)."""
    return [response(db, q) for q in _versions(db, project.id)] if _table_ready(db) else []


def client_quotations(db, client, project_id):
    from app.services.client_intake_service import own_project
    project = own_project(db, client, project_id)
    rows = _versions(db, project.id, published=True) if _table_ready(db) else []
    return _client_copies(db, rows, {q.id for q in rows[:1]})


def latest_published(db, project_ids):
    """The newest published version per project, for the Client's project list."""
    if not project_ids or not _table_ready(db):
        return {}
    newest = (select(ProjectQuotation.project_id, func.max(ProjectQuotation.version).label('version'))
              .where(ProjectQuotation.project_id.in_(project_ids), ProjectQuotation.published_at.is_not(None))
              .group_by(ProjectQuotation.project_id).subquery())
    rows = db.scalars(select(ProjectQuotation).join(newest, (ProjectQuotation.project_id == newest.c.project_id)
                                                    & (ProjectQuotation.version == newest.c.version))).all()
    return {q.project_id: shown for q, shown in zip(rows, _client_copies(db, rows, {q.id for q in rows}))}


def add_version(db, actor, project_id, *, scope_summary, amount, currency, valid_until=None, source='manual'):
    """Save the next version without committing (also used by bid finalization, T3.4)."""
    _require_table(db)
    db.scalar(select(Project.id).where(Project.id == project_id).with_for_update())
    version = (db.scalar(select(func.max(ProjectQuotation.version)).where(ProjectQuotation.project_id == project_id)) or 0) + 1
    quotation = ProjectQuotation(project_id=project_id, version=version, scope_summary=scope_summary[:2000],
                                 amount=amount, currency=currency, valid_until=valid_until,
                                 source=source, created_by=actor.id)
    db.add(quotation)
    db.flush()
    record(db, actor, 'QUOTATION_CREATED', 'project', project_id, f'Saved quotation version {version} ({_money(quotation)}).')
    return quotation


def create(db, actor, project, data):
    quotation = add_version(db, actor, project.id, scope_summary=data.scope_summary, amount=data.amount,
                            currency=data.currency, valid_until=data.valid_until)
    db.commit()
    db.refresh(quotation)
    return response(db, quotation)


def publish(db, actor, project, quotation_id):
    _require_table(db)
    quotation = db.scalar(select(ProjectQuotation).where(ProjectQuotation.id == quotation_id,
                                                         ProjectQuotation.project_id == project.id).with_for_update())
    if quotation is None:
        raise HTTPException(404, 'Quotation not found.')
    if quotation.published_at is not None:
        raise HTTPException(409, 'This quotation version is already published.')
    if quotation.valid_until is not None and quotation.valid_until < date.today():
        raise HTTPException(422, 'This quotation has expired. Save a new version with a later validity date.')
    if quotation.source == BID_SOURCE:
        from app.services.bid_finalization_service import is_current
        from app.services.site_visit_service import require_completed_visit
        if not is_current(db, project.id, quotation.id):
            raise HTTPException(409, 'This final bid was made from an earlier approved BOM. Finalize the bid again '
                                     'and publish that version.')
        require_completed_visit(db, project.id, 'This project needs a completed site visit before its final bid '
                                                'is published to the Client.')
    quotation.published_at, quotation.published_by = datetime.now(), actor.id
    record(db, actor, 'QUOTATION_PUBLISHED', 'project', project.id,
           f'Published quotation version {quotation.version} ({_money(quotation)}) to the Client.')
    from app.services import project_workflow_service as workflow
    if quotation.source == BID_SOURCE:
        from app.services.client_decision_service import bid_reoffered
        bid_reoffered(db, project.id, actor, f'Final bid published again as quotation version {quotation.version}.')
    elif 'for_quotation' in workflow.TRANSITIONS.get(workflow.current_stage(db, project.id), ()):
        workflow.record(db, project.id, 'for_quotation', actor, f'Quotation version {quotation.version} published.')
    db.commit()
    db.refresh(quotation)
    return response(db, quotation)
