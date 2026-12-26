"""T1.3: layout types allowed by service scopes; plan names bound to their floor."""
import pytest
from fastapi import HTTPException

from app.api.dependencies import get_current_user
from app.models import FloorPlan, Project, ProjectFloor
from app.models.client_workflow import ProjectAssignment
from app.services.intake_schema import floor_plan_data
from app.services.service_taxonomy import allowed_layout_types, require_allowed_layouts
from tests.managed_accounts import fixture_client
from tests.test_routing_api import context  # noqa: F401  (shared isolated-DB fixture)


def test_scopes_decide_allowed_layouts():
    assert allowed_layout_types(['electrical']) == ['lighting', 'power']
    assert allowed_layout_types(['data']) == allowed_layout_types(['cctv']) == ['data']  # Q5: CCTV uses data
    assert allowed_layout_types(['cctv', 'electrical']) == ['lighting', 'power', 'data']
    assert allowed_layout_types([]) == ['lighting', 'power', 'data']  # older projects: unrestricted


def _scoped(session, project_id, scopes):
    owner = fixture_client(session)
    session.add(ProjectAssignment(project_id=project_id, client_id=owner.id, created_by_user_id=owner.id,
                                  intake_details={'status': 'assigned', 'service_category': 'renovation', 'service_scopes': scopes}))
    session.flush()


def test_disallowed_layouts_are_refused_and_reported_on_the_project(context):
    client, _, _, session, layout, app, _, admin = context
    _scoped(session, layout.project_id, ['data'])
    require_allowed_layouts(session, layout.project_id, ['data'])  # allowed: no error
    require_allowed_layouts(session, layout.project_id, None)       # nothing chosen: no error
    with pytest.raises(HTTPException) as refused:
        require_allowed_layouts(session, layout.project_id, ['data', 'power'])
    assert refused.value.status_code == 422 and 'Data' in refused.value.detail
    app.dependency_overrides[get_current_user] = lambda: admin
    assert client.get(f'/api/projects/{layout.project_id}').json()['allowed_layout_types'] == ['data']


def test_generated_plan_name_follows_floor_renames_and_custom_names_win(context):
    _, _, _, session, layout, *_ = context
    plan = session.get(FloorPlan, layout.floor_plan_id)
    floor = session.get(ProjectFloor, plan.project_floor_id)
    first = floor_plan_data(session, plan)
    assert first['display_name'] is None and first['name'].startswith('Lower Ground Floor')
    floor.name = 'Basement'
    session.flush()
    assert floor_plan_data(session, plan)['name'].startswith('Basement')  # follows the floor
    plan.display_name = 'Main power plan'
    session.flush()
    assert floor_plan_data(session, plan)['name'] == 'Main power plan'  # a Designer's name wins
    assert session.get(Project, layout.project_id) is not None


def test_layout_change_endpoint_refuses_a_type_outside_the_scope(context):
    from uuid import uuid4
    client, _, _, session, layout, app, *_ = context
    _scoped(session, layout.project_id, ['electrical'])
    designer = session.get(Project, layout.project_id).owner
    app.dependency_overrides[get_current_user] = lambda: designer
    response = client.put(f'/api/projects/{layout.project_id}/floor-plans/{layout.floor_plan_id}/layout-type',
                          json={'request_id': str(uuid4()), 'expected_version': 0, 'layout_type': ['data']},
                          headers={'Origin': 'http://localhost:5173'})
    assert response.status_code == 422, response.text
    assert 'Lighting, Power' in response.text


def test_the_editor_learns_which_devices_a_plan_leaves_out_and_what_it_must_show_for_them(context):
    from uuid import uuid4
    from app.models import SymbolLegend
    client, _, _, session, layout, app, *_ = context
    rows = {name: SymbolLegend(class_id=90001 + index, name=name, is_active=active) for index, (name, active) in enumerate(
        [('Duplex convenience outlet', True), ('Smoke detector', True), ('One gang wall switch', True), ('Old duplex outlet', False)])}
    session.add_all(rows.values()); session.flush()
    designer = session.get(Project, layout.project_id).owner
    app.dependency_overrides[get_current_user] = lambda: designer
    base = f'/api/projects/{layout.project_id}'

    def planning():
        response = client.get(f'{base}/bom?floor_plan_id={layout.floor_plan_id}')
        assert response.status_code == 200, response.text
        value = response.json()['planning']
        return value['allowed_symbol_legend_ids'], value['other_symbol_legend_layouts']

    def shows(*layouts):
        revision = client.get(f'{base}/floor-plans/{layout.floor_plan_id}/layout-type').json()['revision']
        response = client.put(f'{base}/floor-plans/{layout.floor_plan_id}/layout-type', headers={'Origin': 'http://localhost:5173'},
                              json={'request_id': str(uuid4()), 'expected_version': revision, 'layout_type': list(layouts)})
        assert response.status_code == 200, response.text

    outlet, smoke, switch, old = (row.id for row in rows.values())
    shows('lighting')
    allowed, others = planning()
    assert switch in allowed and outlet not in allowed and smoke not in allowed
    assert others[str(outlet)] == 'power' and others[str(smoke)] == 'data'
    assert str(old) not in others and str(switch) not in others  # A type VED switched off is offered nowhere.
    shows('lighting', 'power', 'data')
    allowed, others = planning()
    assert {outlet, smoke, switch} <= set(allowed) and others == {}
