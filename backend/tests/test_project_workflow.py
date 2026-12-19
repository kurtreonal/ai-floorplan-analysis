"""T1.1 project workflow stages: recorded events, derived stages, allowed moves, history."""
from typing import get_args

import pytest

from app.api.dependencies import get_current_user
from app.models import Project
from app.models.client_workflow import ProjectAssignment
from app.models.project_workflow import ProjectWorkflowEvent
from app.schemas.project import WorkflowMove
from app.services import project_workflow_service as workflow
from app.services.local_accounts import credential_for
from tests.managed_accounts import admin_project_payload, fixture_client, managed_account
from tests.test_routing_api import context  # noqa: F401  (shared isolated-DB fixture)

ORIGIN = {'Origin': 'http://localhost:5173'}


@pytest.fixture(scope='module', autouse=True)
def workflow_table():
    # Create the additive table on its own connection BEFORE any test transaction opens:
    # MySQL DDL implicitly commits the connection's open transaction.
    from app.core.database import get_engine
    ProjectWorkflowEvent.__table__.create(get_engine(), checkfirst=True)


def _as_admin(context):
    client, _, _, session, layout, app, other, admin = context
    designer = session.get(Project, layout.project_id).owner
    if credential_for(session, designer.id) is None:
        managed_account(session, designer)
    app.dependency_overrides[get_current_user] = lambda: admin
    return client, session, layout, app, designer, admin


def test_stage_lists_match_and_every_move_targets_a_known_stage():
    assert get_args(WorkflowMove.model_fields['stage'].annotation) == workflow.STAGES
    assert set(workflow.TRANSITIONS) == set(workflow.STAGES) == set(workflow.LABELS)
    assert all(target in workflow.STAGES for moves in workflow.TRANSITIONS.values() for target in moves)


def test_admin_created_project_starts_in_design_and_moves_are_checked(context):
    client, session, _, app, designer, _ = _as_admin(context)
    created = client.post('/api/projects', json=admin_project_payload(designer, fixture_client(session)))
    assert created.status_code == 201, created.text
    assert (created.json()['workflow_stage'], created.json()['workflow_stage_label']) == ('for_design', 'For design')
    url = f"/api/projects/{created.json()['id']}/workflow"

    illegal = client.post(url, json={'stage': 'completed'}, headers=ORIGIN)
    assert illegal.status_code == 409, illegal.text
    moved = client.post(url, json={'stage': 'for_review', 'note': 'Draft ready'}, headers=ORIGIN)
    assert moved.status_code == 200, moved.text
    body = moved.json()
    assert body['stage'] == 'for_review'
    assert [event['stage'] for event in body['history']] == ['for_design', 'for_review']  # time order
    assert body['history'][1]['note'] == 'Draft ready'
    assert {move['stage'] for move in body['allowed_next']} == {'for_design', 'for_approval'}

    app.dependency_overrides[get_current_user] = lambda: designer  # Designers read, never move
    assert client.get(url).json()['allowed_next'] == []
    assert client.post(url, json={'stage': 'for_approval'}, headers=ORIGIN).status_code == 403


def test_projects_without_events_get_a_derived_stage(context):
    _, session, layout, _, _, _ = _as_admin(context)
    assert workflow.current_stage(session, layout.project_id) == 'for_design'  # legacy project, no signals
    requester = fixture_client(session)
    session.add(ProjectAssignment(project_id=layout.project_id, client_id=requester.id, created_by_user_id=requester.id,
                                  intake_details={'status': 'pending_admin'}))
    session.flush()
    assert workflow.current_stage(session, layout.project_id) == 'submitted'


def test_a_pending_client_request_names_no_designer(context):
    """Panel audit A-06: until an Admin assigns it, a Client request has no Designer, even
    though the reviewing Admin owns the project record."""
    client, session, layout, _, designer, _ = _as_admin(context)
    designer.display_name = 'Owner of record'
    session.flush()
    url = f'/api/projects/{layout.project_id}'
    assert client.get(url).json()['designer_name'] == 'Owner of record'
    requester = fixture_client(session)
    session.add(ProjectAssignment(project_id=layout.project_id, client_id=requester.id, created_by_user_id=requester.id,
                                  intake_details={'status': 'pending_admin'}))
    session.flush()
    body = client.get(url).json()
    assert (body['intake_status'], body['designer_name']) == ('pending_admin', None)
