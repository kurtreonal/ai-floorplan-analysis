"""Admin validation of a Client request's required fields (panel item S19, ticket T3.1).

The checklist is built from the fields a Client request already requires, plus the floor-plan
files when the Client marked them "available now". Validate (moving to ``for_validation``) is
refused while any item is missing; Return (``returned_to_client``) needs a note for the Client.
"""
from fastapi import HTTPException
from sqlalchemy import func, select

from app.models import FloorPlan, ProjectFloor
from app.models.client_workflow import ProjectAssignment
from app.services.intake_schema import details
from app.services.project_budget import allocated
from app.services.service_taxonomy import selection

# Stages where the checklist is shown with the workflow summary.
CHECKLIST_STAGES = frozenset({'submitted', 'for_validation', 'returned_to_client'})


def checklist(db, project):
    intake = details(db, db.get(ProjectAssignment, project.id), 'intake_details')
    category, scopes = selection(project, intake)
    items = [
        ('name', 'Project name', bool((project.name or '').strip())),
        ('location', 'Location', bool((project.location or '').strip())),
        ('contact_number', 'Contact number', bool((project.contact_number or '').strip())),
        ('service_category', 'Service category', bool(category)),
        ('service_scopes', 'Service scope', bool(scopes)),
        ('allocated_budget', 'Allocated budget', allocated(db, project.id) is not None),
        ('blueprint_availability', 'Floor-plan availability', bool(project.blueprint_availability)),
    ]
    if project.blueprint_availability == 'available_now':
        files = db.scalar(select(func.count(FloorPlan.id)).join(ProjectFloor, FloorPlan.project_floor_id == ProjectFloor.id)
                          .where(ProjectFloor.project_id == project.id))
        items.append(('floor_plans', 'Floor-plan files', bool(files)))
    return [{'key': key, 'label': label, 'complete': complete} for key, label, complete in items]


def require_move(db, project, stage, note):
    """Checks for the two intake decisions; called before the stage is recorded."""
    if stage == 'for_validation':
        missing = [item['label'] for item in checklist(db, project) if not item['complete']]
        if missing:
            raise HTTPException(422, {'error': {'code': 'REQUIRED_FIELDS_MISSING',
                'message': f"Complete these before validating: {', '.join(missing)}.", 'details': {'missing': missing}}})
    if stage == 'returned_to_client' and not (note or '').strip():
        raise HTTPException(422, {'error': {'code': 'RETURN_NOTE_REQUIRED',
            'message': 'Add a note telling the Client what to change.', 'details': {}}})


def record_decision(db, project, stage, actor, note):
    from app.services.activity_log import record
    if stage == 'for_validation':
        record(db, actor, 'REQUEST_VALIDATED', 'project', project.id, 'Admin validated the request’s required fields.')
    elif stage == 'returned_to_client':
        record(db, actor, 'REQUEST_RETURNED', 'project', project.id, f'Admin returned the request to the Client: {note.strip()}')
