from fastapi import APIRouter, Depends, HTTPException, Path, Request
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session
from typing import Annotated

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.services import signup_service as service

router = APIRouter(prefix='/api/admin/signup-requests', tags=['sign-up requests'])


@router.get('')
def signup_requests(user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    """Google sign-up requests, pending first (Admin only)."""
    try:
        return service.listing(db)
    except SQLAlchemyError:
        db.rollback(); raise HTTPException(503, 'Sign-up requests are temporarily unavailable.') from None


def _review(action, request_id, request, user, db):
    from app.services.local_accounts import require_same_origin
    require_same_origin(request)
    try:
        return action(db, user, request_id)
    except IntegrityError:
        db.rollback(); raise HTTPException(409, 'This sign-up request changed. Reload and try again.') from None
    except SQLAlchemyError:
        db.rollback(); raise HTTPException(503, 'Sign-up requests are temporarily unavailable.') from None


@router.post('/{request_id}/activate')
def activate(request_id: Annotated[int, Path(gt=0)], request: Request,
             user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    """Create a CLIENT account for the request and link its Google identity."""
    return _review(service.activate, request_id, request, user, db)


@router.post('/{request_id}/reject')
def reject(request_id: Annotated[int, Path(gt=0)], request: Request,
           user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    """Refuse the request; that Google account stays unable to sign in."""
    return _review(service.reject, request_id, request, user, db)
