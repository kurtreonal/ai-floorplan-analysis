from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.services import contact_service as service
from app.services.local_accounts import require_same_origin

router = APIRouter(prefix='/api/contact', tags=['Contact'])
Subject = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
Message = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]


class ContactRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    subject: Subject
    message: Message
    website: str = Field(default='', max_length=200)


class PublicContactRequest(ContactRequest):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=255)]
    email: Annotated[str, StringConstraints(strip_whitespace=True, max_length=320, pattern=r'^[^\s@]+@[^\s@]+\.[^\s@]+$')]


class ReplyRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    message: Message


class InternalContactRequest(ContactRequest):
    recipient_id: int | None = Field(default=None, gt=0)


@router.post('/public', status_code=201)
def public_contact(data: PublicContactRequest, request: Request, db: Session = Depends(get_db)):
    require_same_origin(request)
    return service.submit(db, request, data)


@router.post('', status_code=201)
def contact(data: InternalContactRequest, request: Request, user=Depends(require_roles('ADMIN', 'DESIGNER', 'CLIENT')), db: Session = Depends(get_db)):
    require_same_origin(request)
    return service.submit(db, request, data, user)


@router.get('')
def messages(before: int | None = Query(default=None, gt=0), folder: str = Query(default='inbox', pattern='^(inbox|sent)$'), user=Depends(require_roles('ADMIN', 'DESIGNER', 'CLIENT')), db: Session = Depends(get_db)):
    return service.listing(db, user, before, folder)


@router.get('/recipients')
def recipients(q: str = Query(default='', max_length=120), user=Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    return service.recipients(db, user, q)


@router.get('/{identity}')
def message(identity: int, user=Depends(require_roles('ADMIN', 'DESIGNER', 'CLIENT')), db: Session = Depends(get_db)):
    return service.detail(db, user, identity)


@router.post('/{identity}/read')
def read(identity: int, request: Request, user=Depends(require_roles('ADMIN', 'DESIGNER', 'CLIENT')), db: Session = Depends(get_db)):
    require_same_origin(request)
    return service.mark_read(db, user, identity)


@router.post('/{identity}/reply')
def reply(identity: int, data: ReplyRequest, request: Request, user=Depends(require_roles('ADMIN', 'DESIGNER', 'CLIENT')), db: Session = Depends(get_db)):
    require_same_origin(request)
    return service.reply(db, user, identity, data.message, request)
