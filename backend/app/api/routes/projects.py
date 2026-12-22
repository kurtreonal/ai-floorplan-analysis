from typing import Annotated
import logging

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.models.client_workflow import ProjectAssignment
from app.services.local_accounts import require_same_origin
from fastapi import Request
from app.schemas.project import ProjectCreate, ProjectResponse, ProjectUpdate, WorkflowMove
from app.schemas.client_decision import ClientDecisionCreate
from app.schemas.project_bid_finalization import BidFinalizationCreate
from app.schemas.project_quotation import QuotationCreate
from app.schemas.site_visit import SiteVisitCreate, SiteVisitUpdate
from app.services.project_service import (
    ProjectNotFoundError,
    create_project,
    get_accessible_project,
    list_accessible_projects,
    update_project_details,
    ProjectDetailsConflictError,
)


router = APIRouter(prefix="/api/projects", tags=["projects"])
logger = logging.getLogger(__name__)


def project_response(db, project):
    result = ProjectResponse.model_validate(project)
    assignment = db.get(ProjectAssignment, project.id)
    result.client_id = assignment.client_id if assignment else None
    from app.services.intake_schema import details
    intake = details(db,assignment,'intake_details')
    result.layout_type = intake.get('layout_type')
    result.designer_instructions = intake.get('designer_instructions')
    from app.services.project_budget import allocated
    result.allocated_budget=allocated(db,project.id)
    result.service_types = intake.get('service_types') or ([project.service_type] if project.service_type else [])
    from app.services.service_taxonomy import selection
    result.service_category, result.service_scopes = selection(project, intake)
    from app.services.service_taxonomy import allowed_layout_types
    result.allowed_layout_types = allowed_layout_types(result.service_scopes)
    result.intake_status = intake.get('status','assigned')
    result.preferred_designer_id = intake.get('preferred_designer_id')
    preferred = db.get(User,result.preferred_designer_id) if result.preferred_designer_id else None
    result.preferred_designer_name = preferred.display_name if preferred else None
    # A pending Client request is owned by the reviewing Admin until it is assigned (A-06).
    designer = db.get(User, project.owner_id) if result.intake_status != 'pending_admin' else None
    result.designer_name = designer.display_name if designer else None
    from app.services import project_workflow_service as workflow
    result.workflow_stage = workflow.current_stage(db, project.id)
    result.workflow_stage_label = workflow.LABELS[result.workflow_stage]
    return result


def _project_or_404(db, user, project_id):
    try:
        return get_accessible_project(db, current_user=user, project_id=project_id)
    except ProjectNotFoundError:
        raise HTTPException(404, detail={'error': {'code': 'PROJECT_NOT_FOUND',
            'message': 'The requested project was not found.', 'details': {}}}) from None


@router.get('/{project_id}/workflow')
def project_workflow(project_id: Annotated[int, Path(gt=0)],
                     current_user: User = Depends(require_roles('ADMIN', 'DESIGNER')),
                     database_session: Session = Depends(get_db)):
    """Current stage, its history in time order, and (for Admin) the allowed next stages."""
    from app.services import project_workflow_service as workflow
    project = _project_or_404(database_session, current_user, project_id)
    return workflow.summary(database_session, project.id, can_move=current_user.role.name == 'ADMIN')


@router.post('/{project_id}/workflow')
def move_project_stage(project_id: Annotated[int, Path(gt=0)], data: WorkflowMove, request: Request,
                       current_user: User = Depends(require_roles('ADMIN')),
                       database_session: Session = Depends(get_db)):
    """Admin moves a project by hand; a move the workflow does not allow returns 409."""
    from app.services import project_workflow_service as workflow
    require_same_origin(request)
    project = _project_or_404(database_session, current_user, project_id)
    workflow.transition(database_session, project, data.stage, current_user, data.note)
    database_session.commit()
    return workflow.summary(database_session, project.id, can_move=True)


@router.get('/{project_id}/site-visits')
def list_site_visits(project_id: Annotated[int, Path(gt=0)],
                     current_user: User = Depends(require_roles('ADMIN', 'DESIGNER')),
                     database_session: Session = Depends(get_db)):
    """Site visits in time order (T3.2): Admin, or the project's assigned Designer."""
    from app.services import site_visit_service
    return site_visit_service.visits(database_session, _project_or_404(database_session, current_user, project_id))


@router.post('/{project_id}/site-visits', status_code=status.HTTP_201_CREATED)
def schedule_site_visit(project_id: Annotated[int, Path(gt=0)], data: SiteVisitCreate, request: Request,
                        current_user: User = Depends(require_roles('ADMIN', 'DESIGNER')),
                        database_session: Session = Depends(get_db)):
    """Schedule a visit; a time in the past, or an end not after the start, returns 422."""
    from app.services import site_visit_service
    require_same_origin(request)
    project = _project_or_404(database_session, current_user, project_id)
    return site_visit_service.schedule(database_session, current_user, project, data)


@router.patch('/{project_id}/site-visits/{visit_id}')
def update_site_visit(project_id: Annotated[int, Path(gt=0)], visit_id: Annotated[int, Path(gt=0)], data: SiteVisitUpdate,
                      request: Request, current_user: User = Depends(require_roles('ADMIN', 'DESIGNER')),
                      database_session: Session = Depends(get_db)):
    """Mark a scheduled visit completed (once started) or cancelled; any other change returns 409."""
    from app.services import site_visit_service
    require_same_origin(request)
    project = _project_or_404(database_session, current_user, project_id)
    return site_visit_service.update(database_session, current_user, project, visit_id, data)


@router.get('/{project_id}/quotations')
def list_quotations(project_id: Annotated[int, Path(gt=0)],
                    current_user: User = Depends(require_roles('ADMIN', 'DESIGNER')),
                    database_session: Session = Depends(get_db)):
    """Every quotation version, newest first (T3.3): Admin, or the project's assigned Designer."""
    from app.services import quotation_service
    return quotation_service.quotations(database_session, _project_or_404(database_session, current_user, project_id))


@router.post('/{project_id}/quotations', status_code=status.HTTP_201_CREATED)
def create_quotation(project_id: Annotated[int, Path(gt=0)], data: QuotationCreate, request: Request,
                     current_user: User = Depends(require_roles('ADMIN')),
                     database_session: Session = Depends(get_db)):
    """Save a new quotation version; earlier versions are never changed."""
    from app.services import quotation_service
    require_same_origin(request)
    project = _project_or_404(database_session, current_user, project_id)
    return quotation_service.create(database_session, current_user, project, data)


@router.post('/{project_id}/quotations/{quotation_id}/publish')
def publish_quotation(project_id: Annotated[int, Path(gt=0)], quotation_id: Annotated[int, Path(gt=0)], request: Request,
                      current_user: User = Depends(require_roles('ADMIN')),
                      database_session: Session = Depends(get_db)):
    """Show a quotation version to the Client; published again or expired returns 409 or 422."""
    from app.services import quotation_service
    require_same_origin(request)
    project = _project_or_404(database_session, current_user, project_id)
    return quotation_service.publish(database_session, current_user, project, quotation_id)


@router.get('/{project_id}/bid-finalizations')
def bid_finalizations(project_id: Annotated[int, Path(gt=0)],
                      current_user: User = Depends(require_roles('ADMIN')),
                      database_session: Session = Depends(get_db)):
    """The approved BOM the bid is finalized from, and every past finalization (T3.4)."""
    from app.services import bid_finalization_service
    return bid_finalization_service.state(database_session, _project_or_404(database_session, current_user, project_id))


@router.post('/{project_id}/bid-finalizations', status_code=status.HTTP_201_CREATED)
def finalize_bid(project_id: Annotated[int, Path(gt=0)], data: BidFinalizationCreate, request: Request,
                 current_user: User = Depends(require_roles('ADMIN')),
                 database_session: Session = Depends(get_db)):
    """Capture materials, add-on, labor and markup into a final bid and a new quotation version."""
    from app.services import bid_finalization_service
    require_same_origin(request)
    project = _project_or_404(database_session, current_user, project_id)
    return bid_finalization_service.finalize(database_session, current_user, project, data)


@router.get('/{project_id}/bid-summary')
def bid_summary(project_id: Annotated[int, Path(gt=0)],
                current_user: User = Depends(require_roles('ADMIN', 'DESIGNER')),
                database_session: Session = Depends(get_db)):
    """Labor and markup for estimate documents: the Admin's full copy or preview, the Designer's amounts."""
    from app.services.bid_finalization_service import summary
    project = _project_or_404(database_session, current_user, project_id)
    return summary(database_session, current_user.role.name, project.id)


@router.get('/{project_id}/client-decisions')
def list_client_decisions(project_id: Annotated[int, Path(gt=0)],
                          current_user: User = Depends(require_roles('ADMIN', 'DESIGNER')),
                          database_session: Session = Depends(get_db)):
    """What the Client approved or rejected, by whom and when, newest first (T4.1)."""
    from app.services import client_decision_service
    return client_decision_service.decisions(database_session, _project_or_404(database_session, current_user, project_id))


@router.post('/{project_id}/client-decisions', status_code=status.HTTP_201_CREATED)
def record_client_decision(project_id: Annotated[int, Path(gt=0)], data: ClientDecisionCreate, request: Request,
                           current_user: User = Depends(require_roles('CLIENT')),
                           database_session: Session = Depends(get_db)):
    """The Client approves or rejects a published version once; a second decision returns 409."""
    from app.services import client_decision_service
    require_same_origin(request)
    return client_decision_service.decide(database_session, current_user, project_id, data)


@router.patch('/{project_id}', response_model=ProjectResponse)
def update_project_endpoint(project_id: Annotated[int, Path(gt=0)], project_data: ProjectUpdate,
        current_user: User = Depends(require_roles('ADMIN')), database_session: Session = Depends(get_db)):
    from pydantic import ValidationError
    try:
        project = update_project_details(database_session, current_user=current_user,
            project_id=project_id, project_data=project_data)
        result = project_response(database_session, project)
        database_session.commit()
        logger.info('PROJECT_DETAILS_SAVED project_id=%s user_id=%s', project_id, current_user.id)
        return result
    except (ProjectNotFoundError, ProjectDetailsConflictError, SQLAlchemyError, ValidationError) as error:
        database_session.rollback()
        code, response_status = ('PROJECT_NOT_FOUND', 404) if isinstance(error, ProjectNotFoundError) else (
            ('PROJECT_DETAILS_CONFLICT', 409) if isinstance(error, ProjectDetailsConflictError) else (
            ('PROJECT_DETAILS_INVALID', 422) if isinstance(error, ValidationError) else ('PROJECT_UPDATE_FAILED', 503)))
        raise HTTPException(response_status, detail={'error': {'code': code,
            'message': 'Project details could not be saved. Reload before retrying a conflicting edit.', 'details': {}}}) from None


@router.get(
    "",
    response_model=list[ProjectResponse],
    status_code=status.HTTP_200_OK,
)
def list_projects_endpoint(
    current_user: User = Depends(require_roles("ADMIN", "DESIGNER")),
    database_session: Session = Depends(get_db),
) -> list[ProjectResponse]:
    try:
        projects = list_accessible_projects(
            database_session,
            current_user=current_user,
        )
    except SQLAlchemyError:
        database_session.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": {
                    "code": "PROJECT_LIST_FAILED",
                    "message": "Projects could not be loaded.",
                    "details": {},
                }
            },
        ) from None

    return [project_response(database_session, project) for project in projects]


@router.get(
    "/{project_id}",
    response_model=ProjectResponse,
    status_code=status.HTTP_200_OK,
)
def get_project_endpoint(
    project_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("ADMIN", "DESIGNER")),
    database_session: Session = Depends(get_db),
) -> ProjectResponse:
    try:
        project = get_accessible_project(
            database_session,
            current_user=current_user,
            project_id=project_id,
        )
    except ProjectNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error": {
                    "code": "PROJECT_NOT_FOUND",
                    "message": "The requested project was not found.",
                    "details": {},
                }
            },
        ) from None
    except SQLAlchemyError:
        database_session.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": {
                    "code": "PROJECT_DETAIL_FAILED",
                    "message": "The project could not be loaded.",
                    "details": {},
                }
            },
        ) from None

    return project_response(database_session, project)


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project_endpoint(
    project_data: ProjectCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    database_session: Session = Depends(get_db),
) -> ProjectResponse:
    try:
        project = create_project(
            database_session,
            current_user=current_user,
            project_data=project_data,
        )
        database_session.commit()
        database_session.refresh(project)
    except ValueError:
        database_session.rollback()
        raise HTTPException(422, 'Choose a valid client and designer.') from None
    except SQLAlchemyError:
        database_session.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": {
                    "code": "PROJECT_CREATION_FAILED",
                    "message": "The project could not be created.",
                    "details": {},
                }
            },
        ) from None

    return project_response(database_session, project)


@router.delete('/{project_id}', status_code=204)
def delete_project(project_id: Annotated[int, Path(gt=0)], request: Request,
                   user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    require_same_origin(request)
    try:
        project = get_accessible_project(db, current_user=user, project_id=project_id)
        project.status = 'archived'
        from app.services.activity_log import record
        record(db, user, 'PROJECT_ARCHIVED', 'project', project.id, 'Removed project from active projects. Original uploads and saved estimates retained.')
        db.commit()
        logger.info('PROJECT_DELETED project_id=%s user_id=%s retained_history=true', project_id, user.id)
    except ProjectNotFoundError:
        raise HTTPException(404, 'Project not found.') from None
