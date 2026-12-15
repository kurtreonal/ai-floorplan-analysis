from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Path, Request, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.config import (
    ProcessedDirectoryConfigurationError,
    get_max_upload_size_bytes,
    get_processed_directory,
)
from app.core.database import get_db
from app.models import User
from app.schemas.symbol_labelling import (
    LabellingApprovalRead,
    LabellingApprovalWrite,
    LabellingCapabilities,
    LabellingPageDetail,
    LabellingPageSummary,
    LabellingRevisionRead,
    LabellingSetCreate,
    LabellingRevisionWrite,
    LabellingSetDetail,
    LabellingSetSummary,
    LabellingSuggestionsRead,
)
from app.services import symbol_labelling_service as service
from app.services.symbol_labelling_service import SymbolLabellingServiceError


router = APIRouter(prefix="/api/admin/symbol-labelling", tags=["symbol labelling"])
RecordId = Annotated[int, Path(gt=0, le=9_223_372_036_854_775_807)]
# Role gate only; the service decides who may label (ADMIN) or approve (the
# assigned Dataset Approver, who may be an ADMIN or DESIGNER account).
reader = require_roles("ADMIN", "DESIGNER")
STATUS_BY_CODE = {
    "LABELLING_FORBIDDEN": status.HTTP_403_FORBIDDEN,
    "LABELLING_SET_NOT_FOUND": status.HTTP_404_NOT_FOUND,
    "LABELLING_PAGE_NOT_FOUND": status.HTTP_404_NOT_FOUND,
    "LABELLING_REVISION_NOT_FOUND": status.HTTP_404_NOT_FOUND,
    "LABELLING_REVISION_CONFLICT": status.HTTP_409_CONFLICT,
    "LABELLING_APPROVAL_NOT_LATEST": status.HTTP_409_CONFLICT,
    "LABELLING_LABEL_OUT_OF_BOUNDS": 422,
    "LABELLING_UNKNOWN_LEGEND": 422,
    "LABELLING_LEGEND_PAGE_NOT_LABELLABLE": 422,
    "LABELLING_APPROVAL_INCOMPLETE": 422,
    "LABELLING_APPROVAL_SELF_AUTHORED": status.HTTP_403_FORBIDDEN,
    "LABELLING_IMAGE_UNAVAILABLE": status.HTTP_503_SERVICE_UNAVAILABLE,
    "LABELLING_UPLOAD_INVALID": 422,
    "LABELLING_UPLOAD_TOO_LARGE": status.HTTP_413_CONTENT_TOO_LARGE,
    "LABELLING_PAGE_DUPLICATE": status.HTTP_409_CONFLICT,
    "LABELLING_SET_NAME_CONFLICT": status.HTTP_409_CONFLICT,
    "LABELLING_UNAVAILABLE": status.HTTP_503_SERVICE_UNAVAILABLE,
    "LABELLING_SUGGESTIONS_NOT_ALLOWED": status.HTTP_409_CONFLICT,
    "LABELLING_SUGGESTIONS_STALE": status.HTTP_409_CONFLICT,
}


def _error(error: SymbolLabellingServiceError) -> HTTPException:
    return HTTPException(
        status_code=STATUS_BY_CODE.get(error.code, status.HTTP_503_SERVICE_UNAVAILABLE),
        detail={"error": {"code": error.code, "message": error.message, "details": {}}},
    )


@router.get("/capabilities", response_model=LabellingCapabilities)
def get_capabilities(current_user: User = Depends(reader), session: Session = Depends(get_db)):
    try:
        return service.capabilities(session, current_user).__dict__
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.get("/sets", response_model=list[LabellingSetSummary])
def list_sets(current_user: User = Depends(reader), session: Session = Depends(get_db)):
    try:
        return service.list_sets(session, current_user=current_user)
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.post("/sets", response_model=LabellingSetSummary, status_code=status.HTTP_201_CREATED)
def create_set(data: LabellingSetCreate, current_user: User = Depends(reader), session: Session = Depends(get_db)):
    try:
        return service.create_set(session, current_user=current_user, name=data.name, purpose=data.purpose)
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.post("/sets/{set_id}/pages", response_model=LabellingPageSummary, status_code=status.HTTP_201_CREATED)
async def upload_page(request: Request, set_id: RecordId,
                      file: Annotated[UploadFile, File()],
                      page_kind: Annotated[Literal["layout", "legend"], Form()],
                      project_group: Annotated[str, Form(min_length=1, max_length=64)],
                      current_user: User = Depends(reader), session: Session = Depends(get_db)):
    limit = get_max_upload_size_bytes(request.app.state.settings)
    try:
        content = await file.read(limit + 1)
    finally:
        await file.close()
    try:
        if len(content) > limit:
            raise SymbolLabellingServiceError("LABELLING_UPLOAD_TOO_LARGE")
        if not content:
            raise SymbolLabellingServiceError("LABELLING_UPLOAD_INVALID")
        processed_directory = get_processed_directory(request.app.state.settings)
        return service.add_uploaded_page(session, current_user=current_user,
                                         processed_directory=processed_directory, set_id=set_id,
                                         content=content, page_kind=page_kind, project_group=project_group)
    except ProcessedDirectoryConfigurationError:
        raise _error(SymbolLabellingServiceError("LABELLING_UNAVAILABLE")) from None
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.get("/sets/{set_id}", response_model=LabellingSetDetail)
def get_set(set_id: RecordId, current_user: User = Depends(reader), session: Session = Depends(get_db)):
    try:
        return service.get_set(session, current_user=current_user, set_id=set_id)
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.get("/sets/{set_id}/export")
def export_set(set_id: RecordId, current_user: User = Depends(reader), session: Session = Depends(get_db)):
    try:
        return service.export_set(session, current_user=current_user, set_id=set_id)
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.get("/pages/{page_id}", response_model=LabellingPageDetail)
def get_page(page_id: RecordId, current_user: User = Depends(reader), session: Session = Depends(get_db)):
    try:
        return service.get_page(session, current_user=current_user, page_id=page_id)
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.get("/pages/{page_id}/image", response_class=Response,
            responses={200: {"content": {"image/jpeg": {}, "image/png": {}}}})
def get_page_image(request: Request, page_id: RecordId, current_user: User = Depends(reader),
                   session: Session = Depends(get_db)) -> Response:
    try:
        processed_directory = get_processed_directory(request.app.state.settings)
        image = service.get_page_image(session, current_user=current_user,
                                       processed_directory=processed_directory, page_id=page_id)
    except ProcessedDirectoryConfigurationError:
        raise _error(SymbolLabellingServiceError("LABELLING_IMAGE_UNAVAILABLE")) from None
    except SymbolLabellingServiceError as error:
        raise _error(error) from None
    return Response(content=image.content, media_type=image.media_type,
                    headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})


@router.get("/pages/{page_id}/suggestions", response_model=LabellingSuggestionsRead)
def get_page_suggestions(request: Request, page_id: RecordId, current_user: User = Depends(reader),
                         session: Session = Depends(get_db)):
    try:
        processed_directory = get_processed_directory(request.app.state.settings)
        return service.get_page_suggestions(session, current_user=current_user,
                                            processed_directory=processed_directory, page_id=page_id)
    except ProcessedDirectoryConfigurationError:
        raise _error(SymbolLabellingServiceError("LABELLING_UNAVAILABLE")) from None
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.post("/pages/{page_id}/revisions", response_model=LabellingRevisionRead,
             status_code=status.HTTP_201_CREATED)
def save_revision(page_id: RecordId, data: LabellingRevisionWrite, current_user: User = Depends(reader),
                  session: Session = Depends(get_db)):
    try:
        return service.save_revision(session, current_user=current_user, page_id=page_id, data=data)
    except SymbolLabellingServiceError as error:
        raise _error(error) from None


@router.post("/pages/{page_id}/approval", response_model=LabellingApprovalRead)
def approve_revision(page_id: RecordId, data: LabellingApprovalWrite, current_user: User = Depends(reader),
                     session: Session = Depends(get_db)):
    try:
        return service.approve_revision(session, current_user=current_user, page_id=page_id,
                                        revision_id=data.revision_id)
    except SymbolLabellingServiceError as error:
        raise _error(error) from None
