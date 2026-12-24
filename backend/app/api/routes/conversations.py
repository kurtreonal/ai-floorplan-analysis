from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.conversation import ConversationList
from app.services import conversation_service as service

router = APIRouter(prefix='/api/conversations', tags=['conversations'])


@router.get('', response_model=ConversationList)
def list_conversations(before: Annotated[str | None, Query(max_length=80)] = None,
                       kind: Literal['project', 'contact'] | None = None,
                       user: User = Depends(require_roles('ADMIN', 'DESIGNER', 'CLIENT')), db: Session = Depends(get_db)):
    """Project conversations and messages to VED in one list, newest first; ``before`` loads the next page."""
    return service.listing(db, user, before=before, kind=kind)
