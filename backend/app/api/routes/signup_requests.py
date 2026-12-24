from functools import partial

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
    """People who asked for an account, with Google or with the form; pending first (Admin only)."""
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
    """Create a CLIENT account for the request and email its owner."""
    return _review(partial(service.activate, settings=request.app.state.settings), request_id, request, user, db)


@router.post('/{request_id}/reject')
def reject(request_id: Annotated[int, Path(gt=0)], request: Request,
           user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    """Refuse the request; that Google account or email address cannot ask again."""
    return _review(service.reject, request_id, request, user, db)
