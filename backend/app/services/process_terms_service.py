"""Process and terms text, and the Client's agreement to it (panel items S7, S12; ticket T2.2).

An Admin writes the text in Settings (owner answer Q10). User decisions, 22 December 2026:
requests are allowed while no text has been saved; the first draft only describes the app's
steps and reaches nobody until an Admin saves it; a returned request needs a new agreement
only when the text changed.
"""
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import inspect, select
from sqlalchemy.exc import IntegrityError

from app.models import User
from app.models.client_decision import ClientDecision
from app.models.process_terms import ProcessTerms
from app.services.activity_log import record

SUBJECT = 'process_terms'

# A starting point for the Admin, for VED to review. It describes what the app does and holds
# no legal terms and no amounts: charges come from Admin settings.
DRAFT = """How your project works with VED

1. You send a project request with your contact details, location, budget and the work you need.
2. You add your floor plans if you have them. You can also say they will come later.
3. VED checks the request. If something is missing, VED returns it with a note and you can correct it.
4. VED assigns a Designer and may schedule a site visit. If you add the times you are free, the visit is set within them.
5. The Designer prepares the electrical layout and the list of materials. VED reviews them before you see them.
6. VED publishes the plan with its costs, and quotations. You approve or reject each one. A decision can't be changed, but VED can publish a new version for you to decide on.
7. VED sends a final bid for the plan you approved. It adds labor and other charges to the cost of the materials.
8. VED starts the work after you approve the final bid.

The plans and costs in this app are for planning and estimation. They are not permit-ready or professionally approved electrical plans."""


class ProcessTermsCreate(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    body: str = Field(min_length=1, max_length=10000)
    expected_version: int = Field(ge=0, strict=True)


def _ready(db):
    """process_terms is additive (python -m app.core.schema); older databases may lack it."""
    key = ('table', ProcessTerms.__tablename__)
    if key not in db.info:
        tables = inspect(db.connection())
        db.info[key] = tables.has_table(ProcessTerms.__tablename__) and tables.has_table(ClientDecision.__tablename__)
    return db.info[key]


def current(db):
    """The newest saved text, or None while no Admin has saved one."""
    return db.scalar(select(ProcessTerms).order_by(ProcessTerms.version.desc()).limit(1)) if _ready(db) else None


def client_view(terms):
    return {'version': terms.version if terms else None, 'body': terms.body if terms else None}


def admin_view(db):
    rows = db.execute(select(ProcessTerms, User.display_name).join(User, User.id == ProcessTerms.created_by)
                      .order_by(ProcessTerms.version.desc())).all() if _ready(db) else []
    return {'writable': _ready(db), 'draft': DRAFT,
            'versions': [{**client_view(terms), 'created_by_name': name,
                          'created_at': terms.created_at.isoformat() if terms.created_at else None} for terms, name in rows]}


def save(db, admin, data):
    if not _ready(db):
        raise HTTPException(503, 'Finish the process and terms database setup first.')
    latest = current(db)
    changed = HTTPException(409, 'Another Admin saved a newer version. Reload before saving yours.')
    if data.expected_version != (latest.version if latest else 0):
        raise changed
    if latest and latest.body == data.body:
        raise HTTPException(422, f'This is the same text as version {latest.version}. Change it before saving.')
    terms = ProcessTerms(version=data.expected_version + 1, body=data.body, created_by=admin.id)
    try:
        with db.begin_nested():
            db.add(terms)
    except IntegrityError:
        raise changed from None
    record(db, admin, 'PROCESS_TERMS_SAVED', 'process_terms', terms.id, f'Saved process and terms version {terms.version}.')
    db.commit()
    return admin_view(db)


def to_agree(db, project_id=None):
    """The text a request still needs agreement to, or None. A new request has no project yet."""
    terms = current(db)
    if terms is None:
        return None
    agreed = project_id is not None and db.scalar(select(ClientDecision.id).where(
        ClientDecision.project_id == project_id, ClientDecision.subject_type == SUBJECT,
        ClientDecision.subject_id == terms.id)) is not None
    return None if agreed else terms


def require_agreement(db, version, project_id=None):
    """The text to record agreement to, or None. Refuses a request without the current version."""
    terms = to_agree(db, project_id)
    if terms is not None and version != terms.version:
        message = ('Read and agree to the VED process and terms before sending your request.' if version is None else
                   'VED updated its process and terms. Read and agree to the new version, then send your request.')
        raise HTTPException(409, {'error': {'code': 'TERMS_NOT_AGREED', 'message': message,
                                            'details': {'version': terms.version}}})
    return terms


def record_agreement(db, client, project_id, terms):
    """Store the agreement with the request, in the caller's transaction. It never moves the stage."""
    if terms is None:
        return
    db.add(ClientDecision(project_id=project_id, subject_type=SUBJECT, subject_id=terms.id,
                          subject_version=terms.version, decision='approved', decided_by=client.id))
    record(db, client, 'CLIENT_TERMS_AGREED', 'project', project_id, f'Client agreed to process and terms version {terms.version}.')
