"""People waiting for an account: Google sign-ups (ticket T2.1) and the register form (ticket U3).

A Google identity VED does not know, or a form with a proven email address, becomes a pending
request instead of an account. Only an Admin turns it into a CLIENT account. Activation creates
a normal managed account (username from the email), so every existing sign-in rule still holds.
A Google account gets an unusable random password and the identity linked; the Client can set
a password later with "Forgot password". A form keeps the password its owner chose. Google
identities are matched by provider + subject only, never by email.
"""
import logging
import re
import secrets
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import delete, select

from app.models import User
from app.models.account_security import AccountEmail
from app.models.account_signup import AccountRegistration, AccountSignupRequest
from app.models.client_workflow import LinkedIdentity, LocalCredential
from app.services.registration_service import FORM, has_account

logger = logging.getLogger(__name__)


def _now():
    return datetime.now()  # local time without a zone, like every other date the app shows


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
    forms = {form.id: form.details for form in db.scalars(select(AccountRegistration).where(
        AccountRegistration.id.in_([row.subject for row in rows if row.provider == FORM and row.status == 'pending'])))}
    return [{'id': row.id, 'source': 'form' if row.provider == FORM else 'google', 'email': row.email, 'name': row.name,
             'phone_number': forms.get(row.subject, {}).get('phone_number'), 'location': forms.get(row.subject, {}).get('location'),
             'status': row.status, 'user_id': row.user_id, 'created_at': row.created_at, 'last_seen_at': row.last_seen_at, 'reviewed_at': row.reviewed_at} for row in rows]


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


def activate(db, admin, request_id, settings=None):
    """Open the account, always as a CLIENT, and tell its owner by email."""
    from app.repositories.user_repository import find_role_by_name, find_user_by_external_identity
    from app.services.activity_log import record as log_activity
    from app.services.intake_schema import require_fields
    from app.services.local_accounts import hash_password
    request = _pending(db, request_id)
    form = None
    if request.provider == FORM:
        require_fields(db, (User, 'profile_details'))
        form = db.get(AccountRegistration, request.subject)
        if form is None or form.confirmed_at is None:
            raise HTTPException(409, 'This registration is no longer available. Ask the person to register again.')
        if has_account(db, form.email):
            raise HTTPException(409, 'An account with this email address already exists.')
    taken = db.scalar(select(LinkedIdentity.id).where(LinkedIdentity.provider == request.provider,
                                                      LinkedIdentity.subject == request.subject))
    if taken or find_user_by_external_identity(db, provider=request.provider, subject=request.subject):
        raise HTTPException(409, 'This Google account already belongs to a VED account.')
    if form is None and has_account(db, request.email):
        # Two accounts with one address could no longer sign in, or reset a password, with it.
        raise HTTPException(409, 'A VED account already uses this email address. Its owner can sign in with a password and '
                                 'connect Google in Settings. You can reject this request.')
    role = find_role_by_name(db, name='CLIENT')
    if role is None:
        raise HTTPException(503, 'Account roles have not been provisioned.')
    user = User(oauth_provider='local', oauth_subject=secrets.token_hex(32), display_name=request.name or request.email,
                email=request.email, role_id=role.id, **({'profile_details': form.details} if form else {}))
    db.add(user)
    db.flush()
    db.add(LocalCredential(user_id=user.id, username=_username(db, request.email, request.name),
                           # a Google account's password is unusable until its owner resets it
                           password_hash=form.password_hash if form else hash_password(secrets.token_urlsafe(32))))
    if form:
        db.add(AccountEmail(user_id=user.id, email=form.email, verified=True, primary=True))
        db.delete(form)
    else:
        db.add(LinkedIdentity(user_id=user.id, provider=request.provider, subject=request.subject))
    request.status, request.user_id = 'activated', user.id
    request.reviewed_by_user_id, request.reviewed_at = admin.id, _now()
    log_activity(db, admin, 'CLIENT_SIGNUP_ACTIVATED', 'user', user.id, f"Activated a {'registration' if form else 'Google sign-up'} as a Client account.")
    db.commit()
    return {'status': 'activated', 'user_id': user.id, 'emailed': _tell_owner(settings, user.email, google=form is None)}


def _tell_owner(settings, email, google):
    """Email the new Client. The account is open either way, so a failure is only reported."""
    from app.services import email_security
    if not email or settings is None or not email_security.delivery_ready(settings):
        return False
    how = 'Continue with Google' if google else 'your email and the password you chose'
    try:
        email_security.deliver(settings, email, 'Your VED account is open',
                               f'VED opened your account. You can sign in now with {how}, and send your first request.\n\n'
                               f'{settings.frontend_url}/#/signin')
    except HTTPException:
        logger.warning('An account was activated, but its email could not be sent.')
        return False
    return True


def reject(db, admin, request_id):
    from app.services.activity_log import record as log_activity
    request = _pending(db, request_id)
    request.status, request.reviewed_by_user_id, request.reviewed_at = 'rejected', admin.id, _now()
    if request.provider == FORM:  # the password hash and contact details are no longer needed
        db.execute(delete(AccountRegistration).where(AccountRegistration.id == request.subject))
    log_activity(db, admin, 'CLIENT_SIGNUP_REJECTED', 'signup_request', request.id,
                 f"Rejected a {'registration' if request.provider == FORM else 'Google sign-up request'}.")
    db.commit()
    return {'status': 'rejected'}
