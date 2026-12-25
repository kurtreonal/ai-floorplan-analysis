"""Register with a form (redesign ticket U3).

Someone fills in the form, proves the email address with a five-digit code, and then waits
for an Admin. Nothing here creates a user: a confirmed registration becomes one row in the
same sign-up list as Google requests, and only ``signup_service.activate`` turns that row
into an account, which is always a CLIENT.

The replies never tell whether an email address already has an account. Its owner is told
by email instead.
"""
from datetime import datetime, timedelta
import hmac
import secrets

from fastapi import HTTPException
from sqlalchemy import delete, func, select

from app.models import User
from app.models.account_security import AccountEmail
from app.models.account_signup import AccountRegistration, AccountSignupRequest
from app.models.client_workflow import LocalCredential
from app.services import email_security
from app.services.local_accounts import TOO_SOON, hash_password

FORM = 'form'  # AccountSignupRequest.provider for a registration; its subject is the registration id
SESSION_KEY = 'registration_id'
CODE_MINUTES = 5


def has_account(db, email, exclude_user_id=None):
    """Whether any (other) account uses this address, as its email, a proven email or its username."""
    email = (email or '').strip().lower()
    return bool(email) and any(db.scalar(query.limit(1)) is not None for query in (
        select(User.id).where(func.lower(User.email) == email, User.id != (exclude_user_id or 0)),
        select(AccountEmail.id).where(AccountEmail.email == email, AccountEmail.verified.is_(True), AccountEmail.user_id != (exclude_user_id or 0)),
        select(LocalCredential.user_id).where(func.lower(LocalCredential.username) == email, LocalCredential.user_id != (exclude_user_id or 0))))


def _check_pace(db, email, now):
    sent = list(db.scalars(select(AccountRegistration.created_at).where(AccountRegistration.email == email,
        AccountRegistration.created_at > now - timedelta(hours=1)).order_by(AccountRegistration.created_at.desc())))
    if len(sent) >= 10 or sent and sent[0] > now - timedelta(seconds=60):
        raise HTTPException(429, TOO_SOON)


def register(db, request, data):
    """Keep the form and email a code. Sending the form again replaces the code."""
    settings = request.app.state.settings
    if not email_security.delivery_ready(settings):
        raise HTTPException(503, 'Email is not set up on this server, so you cannot register here. Contact VED to open an account.')
    email, now = email_security.normalize_email(data.email), email_security.now()
    _check_pace(db, email, now)
    # Registrations nobody confirmed hold personal details, so they go after a day.
    db.execute(delete(AccountRegistration).where(AccountRegistration.confirmed_at.is_(None),
                                                AccountRegistration.created_at < now - timedelta(days=1)))
    identity, code, password_hash = secrets.token_hex(16), f'{secrets.randbelow(100000):05d}', hash_password(data.password)
    registration = AccountRegistration(id=identity, email=email, created_at=now,
        code_expires_at=now + timedelta(minutes=CODE_MINUTES), code_attempts=0)
    if has_account(db, email):
        email_security.deliver(settings, email, 'You already have a VED account',
            'Someone used this email address to ask for a new VED account. You already have one.\n\n'
            f'Sign in: {settings.frontend_url}/#/signin\n'
            f'Forgot your password: {settings.frontend_url}/#/forgot\n\n'
            'If this was not you, ignore this email. Nothing changed on your account.')
        # The same row and the same steps, but no code can ever match and no details are kept.
        registration.password_hash, registration.details, registration.code_digest = '', {}, secrets.token_hex(32)
    else:
        email_security.send(settings, email, code)
        registration.password_hash = password_hash
        registration.details = {key: getattr(data, key) for key in ('first_name', 'middle_name', 'last_name', 'phone_number', 'location')}
        registration.code_digest = email_security.digest(settings, identity, code)
    db.add(registration)
    db.commit()
    request.session[SESSION_KEY] = identity
    return {'challenge_id': identity, 'expires_in': CODE_MINUTES * 60, 'resend_after': 60}


def confirm(db, request, challenge_id, code):
    """Take the emailed code. The registration then waits for an Admin."""
    now = email_security.now()
    registration = db.scalar(select(AccountRegistration).where(AccountRegistration.id == challenge_id).with_for_update())
    if (request.session.get(SESSION_KEY) != challenge_id or registration is None or registration.confirmed_at
            or registration.code_expires_at <= now or registration.code_attempts >= 5):
        raise HTTPException(400, email_security.CODE_EXPIRED)
    registration.code_attempts += 1
    if not hmac.compare_digest(registration.code_digest, email_security.digest(request.app.state.settings, challenge_id, code)):
        db.commit()
        raise HTTPException(400, email_security.CODE_WRONG)
    # The code proves the address, so this registration replaces every other one for it.
    requests = list(db.scalars(select(AccountSignupRequest).where(AccountSignupRequest.provider == FORM,
                                                                  AccountSignupRequest.email == registration.email)))
    if any(item.status == 'rejected' for item in requests):
        db.delete(registration)
        db.commit()
        raise HTTPException(403, 'VED did not open an account for this email address. Contact VED if you have a question.')
    for item in requests:
        if item.status == 'pending':
            db.delete(item)
    db.execute(delete(AccountRegistration).where(AccountRegistration.email == registration.email, AccountRegistration.id != registration.id))
    registration.confirmed_at = now
    db.add(AccountSignupRequest(provider=FORM, subject=registration.id, email=registration.email,
                                name=full_name(registration.details), status='pending', created_at=datetime.now(), last_seen_at=datetime.now()))
    db.commit()
    request.session.pop(SESSION_KEY, None)
    return {'status': 'pending'}


def full_name(details):
    return ' '.join(details[key] for key in ('first_name', 'middle_name', 'last_name') if details.get(key))


def waiting(db, identifier):
    """The confirmed registration for this email address that no Admin has opened yet, else None."""
    value = (identifier or '').strip().lower()
    if '@' not in value:
        return None
    return db.scalar(select(AccountRegistration).where(AccountRegistration.email == value,
                                                       AccountRegistration.confirmed_at.is_not(None)).limit(1))
