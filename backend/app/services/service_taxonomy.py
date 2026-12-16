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
