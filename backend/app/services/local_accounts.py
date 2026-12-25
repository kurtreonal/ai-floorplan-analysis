"""Password sign-in shares the existing signed session with OIDC."""
import hashlib
import hmac
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request
from sqlalchemy import select,func
from sqlalchemy.exc import IntegrityError

from app.core.config import get_cors_allowed_origins
from app.models import User
from app.models.client_workflow import LocalCredential, LinkedIdentity, AccountAccess
from app.repositories.user_repository import find_role_by_name, find_user_by_external_identity

TOO_SOON = 'Please wait at least 60 seconds between codes. At most 10 codes can be requested per hour.'
_attempts = {}
_attempt_lock = threading.Lock()


def require_same_origin(request: Request):
    origin = request.headers.get('origin')
    allowed = get_cors_allowed_origins(request.app.state.settings)
    if origin not in allowed:
        raise HTTPException(403, 'Open this action from the VED application.')


def throttle(request: Request, username: str):
    # Bound both requests per address and per account, including unknown usernames.
    now = time.monotonic()
    keys = (('ip', request.client.host if request.client else 'unknown'), ('user', username))
    with _attempt_lock:
        for key in list(_attempts):
            if now - _attempts[key][0] > 900:
                del _attempts[key]
        if len(_attempts) > 10000:
            raise HTTPException(429, 'Sign-in is busy. Try again later.')
        for key, limit in zip(keys, (40, 10)):
            count = _attempts.get(key, (now, 0))
            if count[1] >= limit:
                raise HTTPException(429, 'Too many attempts. Try again in 15 minutes.')
        for key in keys:
            start, count = _attempts.get(key, (now, 0))
            _attempts[key] = (start, count + 1)


def space_out(key: str):
    """Allow one code a minute for this key, whether or not it belongs to an account."""
    now = time.monotonic()
    with _attempt_lock:
        if now - _attempts.get(('code', key), (now - 60, 0))[0] < 60:
            raise HTTPException(429, TOO_SOON)
        _attempts[('code', key)] = (now, 1)


def forget_code(key: str):
    """No code went out after all, so the next request need not wait."""
    with _attempt_lock:
        _attempts.pop(('code', key), None)


def hash_password(password: str, salt=None):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=131072, r=8, p=1,
                            maxmem=256 * 1024 * 1024, dklen=32)
    return f'scrypt$131072$8$1${salt.hex()}${digest.hex()}'


def verify_password(password, encoded):
    if not encoded:
        # Equal work for unknown accounts; no plaintext or reversible passwords.
        hash_password(password, bytes(16))
        return False
    try:
        algorithm, n, r, p, salt, digest = encoded.split('$')
        if (algorithm, n, r, p) != ('scrypt', '131072', '8', '1'):
            return False
        actual = hash_password(password, bytes.fromhex(salt)).rsplit('$', 1)[1]
        return hmac.compare_digest(actual, digest)
    except (ValueError, TypeError):
        return False


def credential_for(db, user_id):
    return db.get(LocalCredential, user_id)


def username_taken(db,username,exclude_user_id=None):
    query=select(LocalCredential.user_id).where(func.lower(LocalCredential.username)==username.strip().lower())
    if exclude_user_id is not None:query=query.where(LocalCredential.user_id!=exclude_user_id)
    return db.scalar(query.limit(1)) is not None


def require_free_address(db, *addresses, exclude_user_id=None):
    """One email address belongs to one account. Two accounts with it could no longer sign in with it."""
    from app.services.registration_service import has_account
    if any(has_account(db, address, exclude_user_id) for address in addresses):
        raise HTTPException(409, 'Another VED account already uses this email address.')


def flush_credentials(db):
    try:db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,'This username is already in use. Choose another username.') from None


def lock_account(db, user_id):
    return db.scalar(select(User).where(User.id == user_id).with_for_update().execution_options(populate_existing=True))


PASSWORD_ACTIONS = ('PASSWORD_CHANGED', 'PASSWORD_SET_BY_ADMIN')


def record_password_change(db, actor, user_id):
    """Audit a new password by who set it and when; never the password itself."""
    from app.services.activity_log import record
    own = actor.id == user_id
    record(db, actor, PASSWORD_ACTIONS[0 if own else 1], 'user', user_id,
           'Changed their own password.' if own else 'Admin set a new password for this account.')


def password_changed_at(db, user_id):
    """When the password last changed, or None if it has not changed since this was first recorded."""
    from app.models.account_security import AdminActivity
    return db.scalar(select(AdminActivity.created_at).where(AdminActivity.target_type == 'user',
        AdminActivity.target_id == user_id, AdminActivity.action.in_(PASSWORD_ACTIONS))
        .order_by(AdminActivity.id.desc()).limit(1))


def access_for(db, user_id):
    return db.get(AccountAccess, user_id)


def account_enabled(db, user_id):
    access = access_for(db, user_id)
    return not access or not access.disabled


def session_revision(db, user_id):
    access = access_for(db, user_id)
    return access.session_revision if access else 0


def invalidate_sessions(db, user_id, admin_id=None):
    access = db.scalar(select(AccountAccess).where(AccountAccess.user_id == user_id).with_for_update())
    if access is None:
        access = AccountAccess(user_id=user_id, disabled=False, session_revision=0)
        db.add(access)
    access.session_revision += 1
    access.updated_by_user_id = admin_id
    db.flush()
    return access


def user_for_identifier(db, identifier):
    """The one account matching a username or an account email, else None."""
    value = (identifier or '').strip().lower()
    ids = set(db.scalars(select(LocalCredential.user_id).where(func.lower(LocalCredential.username) == value)))
    if not ids and '@' in value:
        from app.models.account_security import AccountEmail
        ids = set(db.scalars(select(User.id).where(func.lower(User.email) == value)))
        ids |= set(db.scalars(select(AccountEmail.user_id).where(AccountEmail.email == value, AccountEmail.verified.is_(True))))
    return ids.pop() if len(ids) == 1 else None


def sign_in(db, data):
    user_id = user_for_identifier(db, data.username)
    credential = db.scalar(select(LocalCredential).where(LocalCredential.user_id == user_id).with_for_update()) if user_id else None
    from app.services.registration_service import waiting
    registration = None if credential else waiting(db, data.username)
    # One check in every case, so the time it takes says nothing about the account.
    valid = verify_password(data.password, credential.password_hash if credential else registration.password_hash if registration else None)
    if valid and registration:
        raise HTTPException(403, {'error': {'code': 'ACCOUNT_WAITING', 'message': 'VED has not opened your account yet. We will email you when it is ready.'}})
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if credential and credential.locked_until and credential.locked_until > now:
        valid = False
    if credential and not account_enabled(db, credential.user_id):
        valid = False
    if not valid:
        if credential:
            credential.failed_attempts += 1
            if credential.failed_attempts >= 10:
                credential.locked_until = now + timedelta(minutes=15)
            db.commit()
        raise HTTPException(401, 'Email, username or password is incorrect.')
    credential.failed_attempts = 0
    credential.locked_until = None
    db.flush()
    return db.get(User, credential.user_id)


def create_account(db, data):
    from app.services.intake_schema import require_fields
    require_fields(db,(User,'profile_details'))
    if username_taken(db,data.username):
        raise HTTPException(409, 'This username is already in use.')
    require_free_address(db, data.username if '@' in data.username else None, data.email)
    role = find_role_by_name(db, name=data.role)
    if role is None:
        raise HTTPException(503, 'Account roles have not been provisioned.')
    user = User(oauth_provider='local', oauth_subject=secrets.token_hex(32),
                display_name=data.display_name.strip(), email=data.email, role_id=role.id,
                profile_details={key:getattr(data,key) for key in ('first_name','middle_name','last_name','phone_number','location')})
    db.add(user)
    db.flush()
    db.add(LocalCredential(user_id=user.id, username=data.username, password_hash=hash_password(data.password)))
    flush_credentials(db)
    return user


def create_client(db, data):
    return create_account(db, data.model_copy(update={'role': 'CLIENT'}))


def link_identity(db, user, identity):
    if not account_enabled(db, user.id) or (user.role.name != 'ADMIN' and credential_for(db, user.id) is None):
        raise HTTPException(403, 'Ask Admin to set up your username and password first.')
    existing = find_user_by_external_identity(db, provider=identity.provider, subject=identity.subject)
    linked = db.scalar(select(LinkedIdentity).where(LinkedIdentity.provider == identity.provider,
                                                   LinkedIdentity.subject == identity.subject))
    if (existing and existing.id != user.id) or (linked and linked.user_id != user.id):
        raise HTTPException(409, 'This Google account already belongs to another VED account.')
    if not linked:
        db.add(LinkedIdentity(user_id=user.id, provider=identity.provider, subject=identity.subject))
    db.flush()
