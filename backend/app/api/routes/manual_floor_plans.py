from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.schemas.manual_floor_plan import ManualFloorPlanCreate, ManualFloorPlanResponse
from app.services.floor_plan_storage import FloorPlanStorageError
from app.services.local_accounts import require_same_origin
from app.services.manual_floor_plan_service import create
from app.services.project_service import ProjectNotFoundError

router = APIRouter(prefix='/api/projects', tags=['floor plans'])


@router.post('/{project_id}/manual-floor-plans', status_code=201, response_model=ManualFloorPlanResponse)
def create_manual_plan(project_id: Annotated[int, Path(gt=0)], data: ManualFloorPlanCreate, request: Request,
        user=Depends(require_roles('DESIGNER')), db: Session=Depends(get_db)):
    require_same_origin(request)
    try:
        return create(db, user, project_id, data)
    except ProjectNotFoundError:
        db.rollback()
        raise HTTPException(404, 'Project not found.') from None
    except (SQLAlchemyError, FloorPlanStorageError):
        db.rollback()
        raise HTTPException(503, 'The blank workspace could not be saved. Retry with the same request.') from None
