"""Five-digit email verification; codes are never logged, stored or returned."""
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import hmac
import logging
import re
import secrets
import smtplib
import ssl
import threading
import time

from fastapi import HTTPException
from sqlalchemy import select
from app.models import User
from app.models.account_security import AccountEmail, EmailChallenge
from app.services.local_accounts import (TOO_SOON, account_enabled, session_revision, invalidate_sessions, credential_for, hash_password,
    record_password_change)

logger = logging.getLogger(__name__)

CODE_EXPIRED = 'This code is invalid or expired. Request a new code.'
CODE_WRONG = 'The code is incorrect. Check all five digits.'
_unsent = {}  # challenge ids given out for unknown accounts: id -> [expires at, attempts]
_unsent_lock = threading.Lock()


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def normalize_email(value):
    value = str(value).strip().lower()
    if len(value) > 254 or not re.fullmatch(r'[^\s@<>\x00-\x1f]+@[^\s@<>\x00-\x1f]+\.[^\s@<>\x00-\x1f]+', value):
        raise HTTPException(422, 'Enter a valid email address.')
    return value


def missing_delivery_settings(settings):
    required = ('smtp_host', 'smtp_from_email', 'smtp_username', 'smtp_password', 'session_secret')
    missing = []
    for name in required:
        value = getattr(settings, name, None)
        if hasattr(value, 'get_secret_value'):
            value = value.get_secret_value()
        if not value or not str(value).strip():
            missing.append(name.upper())
    return missing


def delivery_ready(settings):
    return not missing_delivery_settings(settings)


def digest(settings, identity, code):
    return hmac.new(settings.session_secret.get_secret_value().encode(), f'{identity}:{code}'.encode(), hashlib.sha256).hexdigest()


def smtp_password(settings):
    value = settings.smtp_password.get_secret_value()
    # Google displays App Passwords in four groups; spaces are presentation only.
    compact = re.sub(r'\s', '', value)
    if settings.smtp_host == 'smtp.gmail.com' and re.fullmatch(r'[A-Za-z0-9]{16}', compact):
        return compact
    return value


def send(settings, email, code):
    deliver(settings, email, 'Your VED verification code',
            f'Your VED code is {code}. It expires in 5 minutes and can be used once.\n\nIf you did not request this, ignore this email. Never share this code.')


def deliver(settings, email, subject, text):
    if not delivery_ready(settings):
        raise HTTPException(503, 'Email verification is not configured. Ask Admin to configure SMTP delivery; no code was sent.')
    message = EmailMessage()
    message['From'], message['To'], message['Subject'] = normalize_email(settings.smtp_from_email), normalize_email(email), subject
    message.set_content(text)
    try:
        client = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=12, context=ssl.create_default_context()) if settings.smtp_implicit_tls else smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=12)
        with client:
            if not settings.smtp_implicit_tls:
                client.starttls(context=ssl.create_default_context())
            sign_in(client, settings)
            client.send_message(message)
    except smtplib.SMTPAuthenticationError as error:
        logger.warning('SMTP server %s rejected the sender sign-in (code %s); check SMTP_USERNAME and SMTP_PASSWORD.',
                       settings.smtp_host, error.smtp_code)
        raise HTTPException(503, 'Email delivery is not working: the mail server rejected the VED sender account. '
                                 'No code was sent. Admin must renew the SMTP password in the server settings.') from None
    except (OSError, smtplib.SMTPException) as error:
        logger.warning('Verification email to %s failed: %s', settings.smtp_host, type(error).__name__)
        raise HTTPException(503, 'The verification email could not be delivered. Try again later or contact Admin.') from None


def sign_in(client, settings):
    """Log in with AUTH PLAIN when offered, so a rejected password surfaces as SMTPAuthenticationError.

    smtplib.login() falls back to AUTH LOGIN after a 535 reply, and Gmail closes the connection on that
    second attempt, which turned every rejected password into a generic disconnect.
    """
    client.ehlo_or_helo_if_needed()
    if 'plain' not in client.esmtp_features.get('auth', '').lower().split():
        client.login(settings.smtp_username, smtp_password(settings))
        return
    client.user, client.password = settings.smtp_username, smtp_password(settings)
    try:
        client.auth('PLAIN', client.auth_plain)
    finally:
        client.password = None


def addresses(db, user_id):
    return list(db.scalars(select(AccountEmail).where(AccountEmail.user_id == user_id).order_by(AccountEmail.primary.desc(), AccountEmail.id)))


def mask(email):
    name, domain = email.split('@', 1)
    return f'{name[:2]}***@{domain}'


def issue(db, request, email, purpose):
    settings = request.app.state.settings
    if not delivery_ready(settings):
        raise HTTPException(503, 'Email verification requires SMTP setup by Admin. No code was sent.')
    # Serialize sends for an account, including concurrent resend requests.
    db.scalar(select(User).where(User.id == email.user_id).with_for_update())
    recent = list(db.scalars(select(EmailChallenge).where(EmailChallenge.user_id == email.user_id,
        EmailChallenge.created_at > now() - timedelta(hours=1)).order_by(EmailChallenge.created_at.desc())))
    if len(recent) >= 10 or recent and recent[0].created_at > now() - timedelta(seconds=60):
        raise HTTPException(429, TOO_SOON)
    identity, code = secrets.token_hex(16), f'{secrets.randbelow(100000):05d}'
    send(settings, email.email, code)
    challenge = EmailChallenge(id=identity, user_id=email.user_id, email_id=email.id, purpose=purpose,
        code_digest=digest(settings, f'{identity}:{session_revision(db, email.user_id)}', code), created_at=now(), expires_at=now() + timedelta(minutes=5), attempts=0, used=False)
    db.add(challenge); db.commit()
    request.session['email_challenge_id'] = identity
    return {'challenge_id': identity, 'destination': mask(email.email), 'expires_in': 300, 'resend_after': 60}


def account_address(db, user):
    """The account email that receives every VED code: the profile email, else a verified one."""
    rows = addresses(db, user.id)
    if not user.email:
        return next((x for x in rows if x.primary and x.verified), None)
    address = normalize_email(user.email)
    record = next((x for x in rows if x.email == address), None)
    if record is None:
        record = AccountEmail(user_id=user.id, email=address, verified=False, primary=False)
        db.add(record); db.flush()
    return record


def pretend(request):
    """The reply to "forgot password" for an unknown account: a challenge that no code can answer."""
    identity, moment = secrets.token_hex(16), time.monotonic()
    with _unsent_lock:
        for key in [key for key, (expires, _) in _unsent.items() if expires <= moment]:
            del _unsent[key]
        _unsent[identity] = [moment + 300, 0]
    request.session['email_challenge_id'] = identity
    return {'challenge_id': identity, 'expires_in': 300, 'resend_after': 60}


def _refuse_unsent(challenge_id):
    """Answer a code for a pretended challenge exactly as a real one would."""
    with _unsent_lock:
        entry = _unsent.get(challenge_id)
        if entry and entry[0] > time.monotonic() and entry[1] < 5:
            entry[1] += 1
            raise HTTPException(400, CODE_WRONG)


def consume(db, request, challenge_id, code):
    challenge = db.scalar(select(EmailChallenge).where(EmailChallenge.id == challenge_id).with_for_update())
    if request.session.get('email_challenge_id') == challenge_id and not challenge:
        _refuse_unsent(challenge_id)
    if request.session.get('email_challenge_id') != challenge_id or not challenge or challenge.used or challenge.expires_at <= now() or challenge.attempts >= 5:
        raise HTTPException(400, CODE_EXPIRED)
    challenge.attempts += 1
    valid = hmac.compare_digest(challenge.code_digest, digest(request.app.state.settings, f'{challenge.id}:{session_revision(db, challenge.user_id)}', code))
    if not valid:
        db.commit()
        raise HTTPException(400, CODE_WRONG)
    if not account_enabled(db, challenge.user_id):
        raise HTTPException(403, 'Account access is unavailable.')
    email = db.get(AccountEmail, challenge.email_id)
    if not email:
        raise HTTPException(400, 'This email is no longer available for authentication.')
    challenge.used = True
    db.flush()
    return challenge


def reset_password(db, user, password):
    credential = credential_for(db, user.id)
    if credential is None:
        raise HTTPException(403, 'Admin must configure this account before password recovery is available.')
    credential.password_hash = hash_password(password)
    credential.failed_attempts, credential.locked_until = 0, None
    record_password_change(db, user, user.id)
    invalidate_sessions(db, user.id)
    db.commit()
