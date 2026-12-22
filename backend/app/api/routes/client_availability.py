from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.client_availability import AvailabilityCreate
from app.services import client_availability_service as service
from app.services.local_accounts import require_same_origin

router = APIRouter(prefix='/api/projects/{project_id}/availability', tags=['client availability'])


@router.get('')
def list_availability(project_id: Annotated[int, Path(gt=0)],
                      user: User = Depends(require_roles('ADMIN', 'DESIGNER', 'CLIENT')), db: Session = Depends(get_db)):
    """The Client's upcoming free times (T5.2), for the Client, the Admin and the assigned Designer."""
    return service.listing(db, user, project_id)


@router.post('', status_code=201)
def add_availability(project_id: Annotated[int, Path(gt=0)], data: AvailabilityCreate, request: Request,
                     client: User = Depends(require_roles('CLIENT')), db: Session = Depends(get_db)):
    """Add a free time; a past, overlapping, too short or too long one returns 422."""
    require_same_origin(request)
    return service.add(db, client, project_id, data)


@router.delete('/{slot_id}')
def remove_availability(project_id: Annotated[int, Path(gt=0)], slot_id: Annotated[int, Path(gt=0)], request: Request,
                        client: User = Depends(require_roles('CLIENT')), db: Session = Depends(get_db)):
    """Remove a free time; one that a booked visit relies on returns 409."""
    require_same_origin(request)
    return service.remove(db, client, project_id, slot_id)
