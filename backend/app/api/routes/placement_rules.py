from fastapi import APIRouter, Depends, HTTPException, Path, Request
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.services import placement_rule_service as service

router = APIRouter(prefix='/api/admin/placement-rules', tags=['placement rules'])


@router.get('')
def placement_rules(user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    """The active rule set and the version history (Admin only)."""
    try:
        return service.overview(db)
    except SQLAlchemyError:
        db.rollback(); raise HTTPException(503, 'Placement rules are temporarily unavailable.') from None


@router.get('/{number}')
def placement_rule_version(number: int = Path(gt=0), user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    """The rules of one version, as they were saved (Admin only)."""
    try:
        return service.version(db, number)
    except SQLAlchemyError:
        db.rollback(); raise HTTPException(503, 'Placement rules are temporarily unavailable.') from None


@router.post('')
def save_placement_rules(data: service.RuleSetWrite, request: Request,
                         user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    """Save the rules as a new active version (earlier versions stay unchanged)."""
    from app.services.local_accounts import require_same_origin
    require_same_origin(request)
    try:
        return service.save_version(db, user, data)
    except IntegrityError:
        db.rollback(); raise HTTPException(409, 'Placement rules changed since you opened them. Reload and try again.') from None
    except SQLAlchemyError:
        db.rollback(); raise HTTPException(503, 'Placement rules are temporarily unavailable.') from None
