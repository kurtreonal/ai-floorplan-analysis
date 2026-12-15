"""Approved-draft Client BOMs are stored in the database, and old JSON files import once."""
import json
import sys
from pathlib import Path
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.models import Project, Role, User
from app.models.account_security import AdminActivity
from app.models.client_workflow import DraftBomPublication
from app.services.approved_bom_publication import ACTION, latest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
import import_draft_bom_files  # noqa: E402


def _session():
    engine = get_engine()
    assert engine.url.database == 'ved_electrical_verify'
    DraftBomPublication.__table__.create(engine, checkfirst=True)  # additive table, as schema top-up does
    connection = engine.connect()
    transaction = connection.begin()
    return connection, transaction, Session(bind=connection, join_transaction_mode='create_savepoint')


def _fixture(session):
    admin = User(oauth_provider='test', oauth_subject=uuid4().hex,
                 role=session.scalar(select(Role).where(Role.name == 'ADMIN')))
    designer = User(oauth_provider='test', oauth_subject=uuid4().hex,
                    role=session.scalar(select(Role).where(Role.name == 'DESIGNER')))
    project = Project(owner=designer, name='Draft BOM project')
    session.add_all((admin, designer, project)); session.flush()
    activity = AdminActivity(actor_id=admin.id, action=ACTION, target_type='project', target_id=project.id,
                             summary='Published the approved project BOM.')
    session.add(activity); session.flush()
    return project, activity


def test_latest_reads_the_stored_publication_for_its_project():
    connection, transaction, session = _session()
    try:
        project, activity = _fixture(session)
        assert latest(session, project.id) is None
        document = {'project_id': project.id, 'publication_id': activity.id, 'plans': [], 'estimate': {'total': '10'}}
        session.add(DraftBomPublication(admin_activity_id=activity.id, project_id=project.id, document=document))
        session.flush()
        assert latest(session, project.id) == document
        assert latest(session, project.id + 1) is None  # another project's activity never leaks
    finally:
        session.close(); transaction.rollback(); connection.close()


def test_old_json_files_import_once(tmp_path):
    connection, transaction, session = _session()
    try:
        project, activity = _fixture(session)
        (tmp_path / f'publication-{activity.id}.json').write_text(json.dumps({'project_id': project.id}), encoding='utf-8')
        (tmp_path / 'publication-999999999.json').write_text(json.dumps({'project_id': project.id}), encoding='utf-8')
        plan = list(import_draft_bom_files.plan_imports(session, tmp_path))
        reasons = {activity_id: reason for activity_id, _, _, reason in plan}
        assert reasons == {activity.id: None, 999999999: 'no matching publication activity'}
        session.add(DraftBomPublication(admin_activity_id=activity.id, project_id=project.id, document={'project_id': project.id}))
        session.flush()
        again = {activity_id: reason for activity_id, _, _, reason in import_draft_bom_files.plan_imports(session, tmp_path)}
        assert again[activity.id] == 'already imported'
    finally:
        session.close(); transaction.rollback(); connection.close()
