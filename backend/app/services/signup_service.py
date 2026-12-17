"""Pending Google sign-ups (panel item S8, ticket T2.1; owner decision item 8).

A Google identity VED does not know becomes a pending request instead of an account.
Only an Admin turns it into a CLIENT account. Activation creates a normal managed account
(username from the email, an unusable random password, the Google identity linked), so
every existing sign-in rule still holds; the Client can set a password later with
"Forgot password". Identities are matched by provider + subject only, never by email.
"""
import re
import secrets
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select

from app.models import User
from app.models.account_signup import AccountSignupRequest
from app.models.client_workflow import LinkedIdentity, LocalCredential


def _now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def record(db, identity):
    """Record or refresh the request for an unknown identity; returns its status."""
    request = db.scalar(select(AccountSignupRequest).where(
        AccountSignupRequest.provider == identity.provider, AccountSignupRequest.subject == identity.subject).with_for_update())
    if request is None:
        request = AccountSignupRequest(provider=identity.provider, subject=identity.subject, status='pending')
        db.add(request)
    elif request.status == 'activated':
        request.status = 'pending'  # the activated account was removed since; ask again
    request.email = identity.email
    request.name = identity.display_name
    request.last_seen_at = _now()
    db.flush()
    return request.status


def listing(db):
    rows = db.scalars(select(AccountSignupRequest).order_by(AccountSignupRequest.status != 'pending',
                                                            AccountSignupRequest.last_seen_at.desc()).limit(200)).all()
    return [{'id': row.id, 'email': row.email, 'name': row.name, 'status': row.status, 'user_id': row.user_id,
             'created_at': row.created_at, 'last_seen_at': row.last_seen_at, 'reviewed_at': row.reviewed_at} for row in rows]


def _pending(db, request_id):
    request = db.scalar(select(AccountSignupRequest).where(AccountSignupRequest.id == request_id).with_for_update())
    if request is None:
        raise HTTPException(404, 'Sign-up request not found.')
    if request.status != 'pending':
        raise HTTPException(409, 'This sign-up request was already reviewed.')
    return request


def _username(db, email, name):
    base = re.sub(r'[^a-z0-9._-]+', '', (email or name or 'client').split('@')[0].lower())[:60] or 'client'
    candidate, suffix = base, 1
    while db.scalar(select(LocalCredential.user_id).where(LocalCredential.username == candidate)) is not None:
        suffix += 1
        candidate = f'{base}{suffix}'
    return candidate


def activate(db, admin, request_id):
    from app.repositories.user_repository import find_role_by_name, find_user_by_external_identity
    from app.services.activity_log import record as log_activity
    from app.services.local_accounts import hash_password
    request = _pending(db, request_id)
    taken = db.scalar(select(LinkedIdentity.id).where(LinkedIdentity.provider == request.provider,
                                                      LinkedIdentity.subject == request.subject))
    if taken or find_user_by_external_identity(db, provider=request.provider, subject=request.subject):
        raise HTTPException(409, 'This Google account already belongs to a VED account.')
    role = find_role_by_name(db, name='CLIENT')
    if role is None:
        raise HTTPException(503, 'Account roles have not been provisioned.')
    user = User(oauth_provider='local', oauth_subject=secrets.token_hex(32), display_name=request.name or request.email,
                email=request.email, role_id=role.id)
    db.add(user)
    db.flush()
    db.add(LocalCredential(user_id=user.id, username=_username(db, request.email, request.name),
                           password_hash=hash_password(secrets.token_urlsafe(32))))  # unusable until reset
    db.add(LinkedIdentity(user_id=user.id, provider=request.provider, subject=request.subject))
    request.status, request.user_id = 'activated', user.id
    request.reviewed_by_user_id, request.reviewed_at = admin.id, _now()
    log_activity(db, admin, 'CLIENT_SIGNUP_ACTIVATED', 'user', user.id, 'Activated a Google sign-up as a Client account.')
    db.commit()
    return {'status': 'activated', 'user_id': user.id}


def reject(db, admin, request_id):
    from app.services.activity_log import record as log_activity
    request = _pending(db, request_id)
    request.status, request.reviewed_by_user_id, request.reviewed_at = 'rejected', admin.id, _now()
    log_activity(db, admin, 'CLIENT_SIGNUP_REJECTED', 'signup_request', request.id, 'Rejected a Google sign-up request.')
    db.commit()
    return {'status': 'rejected'}
