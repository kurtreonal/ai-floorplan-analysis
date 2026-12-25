"""Panel audit A-05 / decision D2: the approve dialog shows what approval publishes.

Approving a proposal publishes its BOM to the Client at once. The Admin now sees the
plan's priced subtotal first, with a warning about unpriced or unmeasured rows. A gap
warns; it never blocks approval.
"""
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.config import Settings
from app.core.database import get_db, get_engine
from app.main import create_app
from app.models import Role, User
from app.ai.floor_plan_interpretation.candidate import CandidateWarning
from app.services import approved_bom_publication as publication
from app.services.draft_approval_service import detector_scores

PRICED = dict(kind='device', name='Duplex outlet', material_name='Outlet', quantity='2', unit='piece',
              unit_price='100.00', currency='PHP', line_total='200.00', floor_id=1)
UNPRICED = dict(kind='device', name='Special purpose outlet', material_name='Outlet SP', quantity='1',
                unit='piece', unit_price=None, currency=None, line_total=None, floor_id=1)
UNMEASURED = dict(kind='wire', name='Wire', material_name='THHN 3.5', quantity='0', unit='meter',
                  unit_price='20.00', currency='PHP', line_total=None, floor_id=1, missing_vertical_inputs=True)


def test_gaps_split_unpriced_from_unmeasured_rows():
    assert publication.gaps([PRICED]) == {'unpriced_count': 0, 'unmeasured_count': 0}
    assert publication.gaps([PRICED, UNPRICED, UNMEASURED]) == {'unpriced_count': 1, 'unmeasured_count': 1}
    assert publication.gaps([dict(PRICED, scale_approved=False)]) == {'unpriced_count': 0, 'unmeasured_count': 1}


def test_preview_reports_the_priced_subtotal_and_its_gaps(monkeypatch):
    monkeypatch.setattr(publication, 'capture_plan',
                        lambda db, admin, project_id, review_id: {'source_items': [PRICED, UNPRICED, UNMEASURED]})
    preview = publication.plan_preview(None, None, 1, 2)
    assert preview['total'] == '200.00' and preview['currency'] == 'PHP'
    assert preview['incomplete'] is True
    assert (preview['unpriced_count'], preview['unmeasured_count']) == (1, 1)
    assert preview['item_count'] == 3
    # The Admin reads the same list the Client gets (Reviews page, 25 December 2026).
    assert sorted((row['name'], row['quantity'], row['cost']) for row in preview['items'])[:2] == [
        ('Outlet', '2', '200.00'), ('Outlet SP', '1', None)]


def test_fully_priced_plan_has_no_gaps(monkeypatch):
    monkeypatch.setattr(publication, 'capture_plan',
                        lambda db, admin, project_id, review_id: {'source_items': [PRICED]})
    preview = publication.plan_preview(None, None, 1, 2)
    assert (preview['total'], preview['incomplete'], preview['unpriced_count'], preview['unmeasured_count']) == ('200.00', False, 0, 0)


def test_scores_are_the_detectors_own_for_devices_still_on_the_plan():
    found = lambda number, score: CandidateWarning(
        code='experimental_detector_score', severity='info', entity_refs=(f'symbol:symbol-{number:04d}',),
        message=f"Training legend pdf-000000000000:p1:A1; score {score:.4f} is not calibrated confidence; tile origin (0, 0) source pixels.")
    other = CandidateWarning(code='equivalent_legend_observations', severity='info',
                             entity_refs=('symbol:symbol-0001',), message='Fused; score 0.9900 of another view.')
    symbols = [dict(id='symbol-0001', disposition='unresolved'), dict(id='symbol-0002', disposition='rejected'),
               dict(id='manual-symbol-0001', disposition='added')]
    assert detector_scores([found(1, .5812), found(2, .5512), other], symbols) == {'symbol-0001': .5812}


@pytest.fixture
def client():
    engine = get_engine()
    assert engine.url.database == 'ved_electrical_verify'
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            with Session(connection, join_transaction_mode='create_savepoint') as db:
                users = {}
                for name in ('ADMIN', 'DESIGNER'):
                    role = db.scalar(select(Role).where(Role.name == name))
                    users[name] = User(oauth_provider='test', oauth_subject=uuid4().hex, role=role)
                    db.add(users[name]); db.flush()
                app = create_app(Settings(_env_file=None, auto_start_demo_worker=False,
                                          auto_start_interpretation_worker=False))
                app.dependency_overrides[get_db] = lambda: db
                app.dependency_overrides[get_current_user] = lambda: users['ADMIN']
                yield TestClient(app), app, users
        finally:
            transaction.rollback()


@pytest.mark.parametrize('part', ['bom', 'plan'])
def test_preview_routes_are_admin_only_and_404_for_an_unknown_draft(client, part):
    http, app, users = client
    assert f'/api/admin/draft-submissions/{{review_id}}/{part}' in http.get('/openapi.json').json()['paths']
    assert http.get(f'/api/admin/draft-submissions/999999999/{part}').status_code == 404
    app.dependency_overrides[get_current_user] = lambda: users['DESIGNER']
    assert http.get(f'/api/admin/draft-submissions/999999999/{part}').status_code == 403
