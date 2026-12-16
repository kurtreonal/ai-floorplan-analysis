"""Service category and scopes (panel items S14, S15; ticket T1.2).

A project has one category (new construction, renovation or maintenance/repair; single
choice, owner decision Q6) and one or more scopes (data, electrical, CCTV). Both live in
`project_assignments.intake_details`. Projects created before T1.2 stored a multi-select
`service_types` list; `selection()` maps those so older projects still display and edit.
"""
CATEGORIES = ('new_construction', 'renovation', 'maintenance_repair')
SCOPES = ('data', 'electrical', 'cctv')
_LEGACY_SCOPES = {'data_installation': 'data', 'electrical_installation': 'electrical', 'cctv_installation': 'cctv'}


def from_legacy(service_types):
    """(category, scopes) from an old multi-select list. Other has no equivalent."""
    values = list(service_types or [])
    category = next((value for value in CATEGORIES if value in values), None)
    scopes = [scope for legacy, scope in _LEGACY_SCOPES.items() if legacy in values]
    return category, [scope for scope in SCOPES if scope in scopes]


def selection(project, intake):
    """The project's (category, scopes): stored T1.2 values first, else the legacy mapping."""
    intake = intake or {}
    if intake.get('service_category') or intake.get('service_scopes'):
        return intake.get('service_category'), list(intake.get('service_scopes') or [])
    legacy = intake.get('service_types') or ([project.service_type] if getattr(project, 'service_type', None) else [])
    return from_legacy(legacy)


# T1.3 (panel items S17, S18): which plan layout types a project's scopes allow.
# Owner decision Q5: CCTV uses the data layout.
LAYOUT_TYPES = ('lighting', 'power', 'data')
LAYOUT_LABELS = {'lighting': 'Lighting', 'power': 'Power', 'data': 'Data'}
_LAYOUTS_BY_SCOPE = {'electrical': ('lighting', 'power'), 'data': ('data',), 'cctv': ('data',)}


def allowed_layout_types(scopes):
    """Layout types allowed by the scopes; a project with no scopes (older data) allows all."""
    if not scopes:
        return list(LAYOUT_TYPES)
    allowed = {layout for scope in scopes for layout in _LAYOUTS_BY_SCOPE.get(scope, ())}
    return [layout for layout in LAYOUT_TYPES if layout in allowed]


def project_allowed_layout_types(db, project_id):
    from app.models import Project
    from app.models.client_workflow import ProjectAssignment
    from app.services.intake_schema import details
    project = db.get(Project, project_id)
    _, scopes = selection(project, details(db, db.get(ProjectAssignment, project_id), 'intake_details'))
    return allowed_layout_types(scopes)


def require_allowed_layouts(db, project_id, layout):
    """Refuse (422) plan layout types the project's service scopes do not include."""
    from fastapi import HTTPException
    requested = [layout] if isinstance(layout, str) else list(layout or [])
    if not requested:
        return
    allowed = project_allowed_layout_types(db, project_id)
    if any(item not in allowed for item in requested):
        names = ', '.join(LAYOUT_LABELS[item] for item in allowed)
        raise HTTPException(422, f"This project's service scope allows only these layouts: {names}.")
