"""T2.1: an unknown Google identity becomes a pending sign-up request that Admin reviews."""
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.models import Role, User
from app.models.account_signup import AccountSignupRequest
from app.models.client_workflow import LinkedIdentity, LocalCredential
from app.services import signup_service
from app.services.authentication import (
    AccountNotProvisioned, AccountPendingActivation, ExternalOIDCIdentity, resolve_external_user,
)
from tests.test_routing_api import context  # noqa: F401  (shared isolated-DB fixture)


@pytest.fixture(scope='module', autouse=True)
def signup_table():
    # Own connection, before any test transaction opens: MySQL DDL commits implicitly.
    engine = get_engine()
    assert engine.url.database == 'ved_electrical_verify'
    AccountSignupRequest.__table__.create(engine, checkfirst=True)


@pytest.fixture
def db(monkeypatch):
    connection = get_engine().connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode='create_savepoint')
    monkeypatch.setattr('app.services.activity_log.record', lambda *a, **k: None)
    if session.scalar(select(Role).where(Role.name == 'CLIENT')) is None:
        session.add(Role(name='CLIENT')); session.flush()  # the isolated schema seeds only ADMIN and DESIGNER
    try:
        yield session
    finally:
        session.close(); transaction.rollback(); connection.close()


def _identity(subject=None, email='new.client@example.test'):
    return ExternalOIDCIdentity(provider='google', subject=subject or uuid4().hex, email=email, display_name='New Client')


def _admin(db):
    admin = User(oauth_provider='test', oauth_subject=uuid4().hex, role=db.scalar(select(Role).where(Role.name == 'ADMIN')))
    db.add(admin); db.flush()
    return admin


def _requests(db, subject):
    return db.scalars(select(AccountSignupRequest).where(AccountSignupRequest.subject == subject)).all()


def test_unknown_google_user_gets_one_pending_request_and_no_account(db):
    identity = _identity()
    users_before = db.scalar(select(func.count()).select_from(User))
    for _ in range(3):  # repeat sign-ins
        with pytest.raises(AccountPendingActivation):
            resolve_external_user(db, identity)
    [request] = _requests(db, identity.subject)
    assert (request.status, request.email) == ('pending', identity.email)
    assert db.scalar(select(func.count()).select_from(User)) == users_before


def test_activation_creates_a_client_who_can_sign_in_with_google(db):
    identity = _identity()
    with pytest.raises(AccountPendingActivation):
        resolve_external_user(db, identity)
    [request] = _requests(db, identity.subject)
    result = signup_service.activate(db, _admin(db), request.id)
    user, created = resolve_external_user(db, identity)
    assert user.id == result['user_id'] and user.role.name == 'CLIENT' and created is False
    assert db.get(LocalCredential, user.id).username == 'new.client'
    assert db.scalar(select(LinkedIdentity.user_id).where(LinkedIdentity.subject == identity.subject)) == user.id
    with pytest.raises(HTTPException) as again:
        signup_service.activate(db, _admin(db), request.id)
    assert again.value.status_code == 409


def test_rejected_requests_stay_blocked(db):
    identity = _identity()
    with pytest.raises(AccountPendingActivation):
        resolve_external_user(db, identity)
    [request] = _requests(db, identity.subject)
    signup_service.reject(db, _admin(db), request.id)
    with pytest.raises(AccountNotProvisioned):
        resolve_external_user(db, identity)
    assert _requests(db, identity.subject)[0].status == 'rejected'


def test_matching_uses_provider_and_subject_never_email(db):
    first, second = _identity(email='same@example.test'), _identity(email='same@example.test')
    for identity in (first, second):
        with pytest.raises(AccountPendingActivation):
            resolve_external_user(db, identity)
    assert len(_requests(db, first.subject)) == len(_requests(db, second.subject)) == 1


def test_only_admin_reviews_sign_up_requests(context):
    from app.api.dependencies import get_current_user
    client, _, _, _, _, app, designer, admin = context
    app.dependency_overrides[get_current_user] = lambda: designer
    assert client.get('/api/admin/signup-requests').status_code == 403
    app.dependency_overrides[get_current_user] = lambda: admin
    assert client.get('/api/admin/signup-requests').status_code == 200
