"""Email codes: forgot password, change password and change the account email.

Every code goes to the account email (see ``email_security.account_address``).
Sign-in itself is username/email + password, or Google; it never asks for a code.
"""
import time
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.database import get_db
from app.models import User
from app.models.account_security import AccountEmail
from app.services import email_security as service
from app.services.local_accounts import (require_same_origin, throttle, space_out, forget_code, lock_account, session_revision,
    invalidate_sessions, account_enabled, credential_for, user_for_identifier, require_free_address)

router = APIRouter(prefix='/api/auth', tags=['email security'])


class ChangeEmail(BaseModel):
    model_config = ConfigDict(extra='forbid')
    email: str = Field(max_length=254)


class Recover(BaseModel):
    model_config = ConfigDict(extra='forbid')
    identifier: str = Field(min_length=3, max_length=254)


class VerifyCode(BaseModel):
    model_config = ConfigDict(extra='forbid')
    challenge_id: str = Field(pattern=r'^[a-f0-9]{32}$')
    code: str = Field(pattern=r'^\d{5}$', repr=False)


class ResetPassword(BaseModel):
    model_config = ConfigDict(extra='forbid')
    password: str = Field(min_length=8, max_length=256, repr=False)
    confirm_password: str = Field(min_length=8, max_length=256, repr=False)

    @model_validator(mode='after')
    def matching_passwords(self):
        if self.password != self.confirm_password:
            raise ValueError('The passwords do not match.')
        return self


@router.post('/password-code')
def password_code(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Email a code that lets a signed-in user change their password without the old one."""
    require_same_origin(request)
    email = service.account_address(db, user)
    if email is None:
        raise HTTPException(422, 'Your account has no email address. Ask Admin to add one.')
    return service.issue(db, request, email, 'change_password')


@router.post('/emails', status_code=201)
def change_email(data: ChangeEmail, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Email a code to the new address; it becomes the account email once verified."""
    require_same_origin(request); lock_account(db, user.id)
    address = service.normalize_email(data.email)
    record = db.scalar(select(AccountEmail).where(AccountEmail.user_id == user.id, AccountEmail.email == address))
    if record is None:
        record = AccountEmail(user_id=user.id, email=address, verified=False, primary=False)
        db.add(record); db.flush()
    return service.issue(db, request, record, 'verify_primary')


@router.post('/recover')
def recover(data: Recover, request: Request, db: Session = Depends(get_db)):
    """Forgot password: email a code to the account matching a username or email.

    The reply is the same whether or not an account matched, so it does not reveal accounts.
    """
    require_same_origin(request)
    identifier = data.identifier.strip().lower()
    throttle(request, 'recover:' + identifier)
    if not service.delivery_ready(request.app.state.settings):
        raise HTTPException(503, 'Email is not set up on this server. Ask Admin to reset your password.')
    space_out(identifier)
    user_id = user_for_identifier(db, data.identifier)
    user = db.get(User, user_id) if user_id else None
    email = service.account_address(db, user) if user and account_enabled(db, user.id) and credential_for(db, user.id) else None
    try:
        result = service.issue(db, request, email, 'reset_password') if email else service.pretend(request)
    except HTTPException as error:
        if error.status_code != 429:
            forget_code(identifier)
            raise
        # This account just got a code under its other name. Saying so would show that it exists.
        result = service.pretend(request)
    return {key: value for key, value in result.items() if key != 'destination'}


@router.post('/verify-code')
def verify(data: VerifyCode, request: Request, db: Session = Depends(get_db)):
    require_same_origin(request)
    challenge = service.consume(db, request, data.challenge_id, data.code)
    if challenge.purpose == 'verify_primary':
        user = get_current_user(request, db)
        if user.id != challenge.user_id:
            raise HTTPException(403, 'Start the email change again from your account.')
        proven = db.get(AccountEmail, challenge.email_id)
        require_free_address(db, proven.email if proven else None, exclude_user_id=user.id)
        for email in service.addresses(db, user.id):
            if email.id == challenge.email_id:
                email.verified, email.primary = True, True
                user.email = email.email
            elif email.primary:
                email.verified, email.primary = False, False
        access = invalidate_sessions(db, user.id)
        db.commit(); request.session['account_revision'] = access.session_revision
        request.session.pop('email_challenge_id', None)
        return {'status': 'verified', 'email': user.email}
    if challenge.purpose == 'reset_password':
        db.get(AccountEmail, challenge.email_id).verified = True  # the code proved the address works
        request.session.clear()
        request.session.update(reset_user=challenge.user_id, reset_revision=session_revision(db, challenge.user_id), reset_expires=time.time() + 300)
        db.commit()
        return {'status': 'password_reset_ready'}
    raise HTTPException(400, 'This code is for a different step. Start again.')


@router.post('/reset-password')
def reset(data: ResetPassword, request: Request, db: Session = Depends(get_db)):
    require_same_origin(request)
    user_id = request.session.get('reset_user')
    user = lock_account(db, user_id) if type(user_id) is int else None
    if not user or request.session.get('reset_expires', 0) < time.time() or request.session.get('reset_revision') != session_revision(db, user.id):
        raise HTTPException(403, 'Request a new password recovery code.')
    if not account_enabled(db, user.id):
        raise HTTPException(403, 'Contact Admin about your account access.')
    service.reset_password(db, user, data.password)
    request.session.clear()
    return {'status': 'password_reset'}
