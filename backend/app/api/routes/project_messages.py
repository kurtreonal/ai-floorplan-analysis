from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Request
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.project_message import ProjectMessageCreate, ProjectMessagesRead
from app.services import project_message_service as service
from app.services.local_accounts import require_same_origin

router = APIRouter(prefix='/api', tags=['project messages'])
participant = require_roles('ADMIN', 'DESIGNER', 'CLIENT')


@router.get('/projects/{project_id}/messages')
def list_messages(project_id: Annotated[int, Path(gt=0)], before: Annotated[int | None, Query(gt=0)] = None,
                  user: User = Depends(participant), db: Session = Depends(get_db)):
    """One page of the conversation, oldest first; ``before`` loads the page above it (T5.1)."""
    return service.listing(db, user, project_id, before)


@router.post('/projects/{project_id}/messages', status_code=201)
def send_message(project_id: Annotated[int, Path(gt=0)], data: ProjectMessageCreate, request: Request,
                 user: User = Depends(participant), db: Session = Depends(get_db)):
    require_same_origin(request)
    return service.send(db, user, project_id, data)


@router.get('/notifications/messages')
def unread_messages(user: User = Depends(participant), db: Session = Depends(get_db)):
    """Unread project messages for the bell, for every role."""
    return service.unread(db, user)


@router.post('/notifications/messages/read')
def read_messages(data: ProjectMessagesRead, request: Request,
                  user: User = Depends(participant), db: Session = Depends(get_db)):
    require_same_origin(request)
    return service.mark_read(db, user, data.project_id, data.through_id)
