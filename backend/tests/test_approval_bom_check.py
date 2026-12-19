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
from app.services import approved_bom_publication as publication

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


def test_fully_priced_plan_has_no_gaps(monkeypatch):
    monkeypatch.setattr(publication, 'capture_plan',
                        lambda db, admin, project_id, review_id: {'source_items': [PRICED]})
    preview = publication.plan_preview(None, None, 1, 2)
    assert (preview['total'], preview['incomplete'], preview['unpriced_count'], preview['unmeasured_count']) == ('200.00', False, 0, 0)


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


def test_preview_route_is_admin_only_and_404s_for_an_unknown_draft(client):
    http, app, users = client
    assert '/api/admin/draft-submissions/{review_id}/bom' in http.get('/openapi.json').json()['paths']
    assert http.get('/api/admin/draft-submissions/999999999/bom').status_code == 404
    app.dependency_overrides[get_current_user] = lambda: users['DESIGNER']
    assert http.get('/api/admin/draft-submissions/999999999/bom').status_code == 403
