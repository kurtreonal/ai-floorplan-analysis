"""T1.2: one service category plus at least one scope; Other is retired; old projects map."""
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.schemas.project import ProjectCreate, ProjectUpdate, ServiceSelection
from app.services.service_taxonomy import from_legacy, selection

BASE = dict(name='Shop', location='Ortigas', contact_number='0917 555 0101', blueprint_availability='later',
            allocated_budget='1000', service_category='new_construction', service_scopes=['electrical', 'cctv'])
REVISION = 'a' * 64


def test_a_category_and_at_least_one_scope_are_required():
    assert ProjectCreate.model_validate(BASE).service_scopes == ['electrical', 'cctv']
    for defect in ({'service_category': None}, {'service_scopes': []}, {'service_scopes': ['data', 'data']},
                   {'service_category': 'other'}, {'service_scopes': ['plumbing']}):
        with pytest.raises(ValidationError):
            ProjectCreate.model_validate(BASE | defect)


def test_new_construction_cannot_be_combined_with_another_category():
    # Single choice (owner decision Q6): a list of categories is not a valid value.
    with pytest.raises(ValidationError):
        ProjectCreate.model_validate(BASE | {'service_category': ['new_construction', 'renovation']})


def test_other_is_refused_on_create_and_edit():
    for retired in ({'service_types': ['other']}, {'service_type': 'other'}, {'service_type_other': 'Solar'}):
        with pytest.raises(ValidationError, match='Other is no longer a service'):
            ProjectCreate.model_validate(BASE | retired)
        with pytest.raises(ValidationError, match='Other is no longer a service'):
            ProjectUpdate.model_validate({'expected_details_revision': REVISION} | retired)
    with pytest.raises(ValidationError):
        ServiceSelection.model_validate({'service_category': 'renovation', 'service_scopes': []})


def test_old_multi_select_projects_still_map():
    assert from_legacy(['renovation', 'electrical_installation', 'data_installation']) == ('renovation', ['data', 'electrical'])
    assert from_legacy(['other']) == (None, [])
    legacy_column = SimpleNamespace(service_type='maintenance_repair')
    assert selection(legacy_column, {}) == ('maintenance_repair', [])
    stored = {'service_category': 'renovation', 'service_scopes': ['cctv'], 'service_types': ['new_construction']}
    assert selection(legacy_column, stored) == ('renovation', ['cctv'])  # T1.2 values win


def test_retired_service_types_are_refused_on_every_write():
    """Panel audit A-07: no write accepts the old multi-select list or the single legacy field."""
    from app.services.client_intake_service import ClientProjectRequest
    request = BASE | {'request_id': '12345678-1234-1234-1234-123456789012'}
    writes = [(ProjectCreate, BASE), (ClientProjectRequest, request), (ProjectUpdate, {'expected_details_revision': REVISION})]
    for model, body in writes:
        for retired in ({'service_types': ['new_construction', 'renovation']}, {'service_type': 'renovation'}):
            with pytest.raises(ValidationError, match='Service types are retired'):
                model.model_validate(body | retired)
        assert model.model_validate(body)  # category and scopes alone are accepted
