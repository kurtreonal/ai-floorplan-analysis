"""Register with a form: details, then the code from the email. An Admin opens the account."""
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import Field
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.routes.email_security import VerifyCode
from app.core.database import get_db
from app.schemas.client_workflow import PersonDetails
from app.services import registration_service as service
from app.services.local_accounts import require_same_origin, throttle

router = APIRouter(prefix='/api/auth/register', tags=['registration'])


class Registration(PersonDetails):
    """There is no role field: a registration can only become a Client."""
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=256, repr=False)


def _run(db, action, *arguments):
    try:
        return action(db, *arguments)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(503, 'Registration is temporarily unavailable. Try again in a few minutes.') from None


@router.post('', status_code=201)
def register(data: Registration, request: Request, db: Session = Depends(get_db)):
    """Email a code to confirm the address. The reply is the same when an account already exists."""
    require_same_origin(request)
    throttle(request, 'register:' + data.email.strip().lower())
    return _run(db, service.register, request, data)


@router.post('/confirm')
def confirm(data: VerifyCode, request: Request, db: Session = Depends(get_db)):
    """Take the emailed code; the registration then waits for an Admin."""
    require_same_origin(request)
    return _run(db, service.confirm, request, data.challenge_id, data.code)
