"""Keep full Designer handoff comments in assignment JSON, with audit identities."""
from sqlalchemy import select

from app.models import Project, ProjectAssignment
from app.models.account_security import AdminActivity
from app.services.intake_schema import details

COMMENT_ACTION = 'PROJECT_COMMENTED'


def history(intake):
    values = intake.get('designer_instruction_history') or []
    if not isinstance(values, list):
        return []
    return [entry for entry in values if isinstance(entry, dict) and isinstance(entry.get('body'), str) and entry['body'].strip()]


def capture(db, actor, assignment, *, previous=None):
    if actor.role.name != 'ADMIN':
        raise PermissionError('Only Admin can write Designer handoff comments.')
    intake = dict(assignment.intake_details or {})
    current = intake.get('designer_instructions') or None
    if current == previous:
        return
    entries = history(intake)
    # Preserve a pre-history value without inventing its original author/date.
    if previous and not any(entry['body'] == previous for entry in entries):
        entries.append({'activity_id': None, 'body': previous})
    if current:
        event = AdminActivity(actor_id=actor.id, action=COMMENT_ACTION, target_type='project',
            target_id=assignment.project_id, summary='Admin added or updated instructions for the assigned Designer.')
        db.add(event); db.flush()
        entries.append({'activity_id': event.id, 'body': current})
    assignment.intake_details = {**intake, 'designer_instruction_history': entries}


def saved_instructions(db, user):
    """Legacy notes remain readable even when no notification identity exists."""
    rows = db.execute(select(Project, ProjectAssignment).join(ProjectAssignment,
        ProjectAssignment.project_id == Project.id).where(Project.owner_id == user.id,
        Project.status != 'archived').order_by(Project.id.desc())).all()
    result = []
    for project, assignment in rows:
        intake = details(db, assignment, 'intake_details')
        entries = history(intake)
        notes = [entry['body'] for entry in entries if not entry.get('activity_id')]
        current = intake.get('designer_instructions')
        if current and not any(entry['body'] == current for entry in entries):
            notes.append(current)
        for index, body in enumerate(notes):
            result.append(dict(id=f'{project.id}:{index}', project_name=project.name, body=body,
                href=f'#/app/projects/{project.id}'))
    return result
