from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query, Request, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.processing_job import (
    ProcessingJobCancellationResponse,
    ProcessingJobStartResponse,
    ProcessingJobStatusResponse,
    ProcessingJobHistoryItemResponse,
    ProcessingPageOutcomeResponse,
)
from app.services.processing_execution_service import (
    ProcessingExecutionError,
    request_processing_cancellation,
)
from app.services.processing_job_service import (
    ActiveProcessingJobError,
    DEFAULT_PROCESSING_JOB_HISTORY_LIMIT,
    FloorPlanNotFoundError,
    MAXIMUM_PROCESSING_JOB_HISTORY_LIMIT,
    ProcessingJobNotFoundError,
    get_accessible_processing_job,
    get_safe_processing_error_message,
    list_accessible_processing_jobs,
    start_floor_plan_processing,
)
from app.services.interpretation_page_outcome_service import PageSelectionError, list_page_outcomes
from app.schemas.drawing_selection import DrawingRegionProcessingRequest
from app.services.drawing_selection_service import DrawingSelectionError, start_drawing_region_processing
from app.ai.floor_plan_interpretation.experimental_pull_station import ExperimentalLocatorUnavailable
from app.ai.floor_plan_interpretation.experimental_symbol_detector import ExperimentalDetectorUnavailable
from app.services.connectivity_summary_service import job_connectivity_summary


router = APIRouter(tags=["processing jobs"])


def _api_error(
    *,
    status_code: int,
    code: str,
    message: str,
    details: dict[str, object] | None = None,
) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={
            "error": {
                "code": code,
                "message": message,
                "details": dict(details or {}),
            }
        },
    )


@router.get(
    "/api/floor-plans/{floor_plan_id}/processing-jobs",
    response_model=list[ProcessingJobHistoryItemResponse],
    status_code=status.HTTP_200_OK,
)
def list_processing_job_history_endpoint(
    floor_plan_id: Annotated[int, Path(gt=0)],
    limit: Annotated[
        int,
        Query(ge=1, le=MAXIMUM_PROCESSING_JOB_HISTORY_LIMIT),
    ] = DEFAULT_PROCESSING_JOB_HISTORY_LIMIT,
    current_user: User = Depends(require_roles("ADMIN", "DESIGNER")),
    database_session: Session = Depends(get_db),
) -> list[ProcessingJobHistoryItemResponse]:
    try:
        processing_jobs = list_accessible_processing_jobs(
            database_session,
            current_user=current_user,
            floor_plan_id=floor_plan_id,
            limit=limit,
        )
    except FloorPlanNotFoundError:
        raise _api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="FLOOR_PLAN_NOT_FOUND",
            message="The requested floor plan was not found.",
        ) from None
    except SQLAlchemyError:
        database_session.rollback()
        raise _api_error(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="PROCESSING_JOB_HISTORY_FAILED",
            message="Processing-job history could not be loaded.",
        ) from None

    return [
        ProcessingJobHistoryItemResponse(
            job_id=processing_job.id,
            type=processing_job.job_type,
            status=processing_job.status,
            progress=processing_job.progress,
            error_message=get_safe_processing_error_message(processing_job, database_session),
            source_connectivity=job_connectivity_summary(database_session,job_id=processing_job.id),
            page_outcomes=[
                ProcessingPageOutcomeResponse(
                    page_number=row.page_number,
                    selection_state=row.selection_state,
                    status=row.status,
                    progress=row.progress,
                    failure_code=row.failure_code,
                    candidate_run_id=row.candidate_run_id,
                )
                for row in list_page_outcomes(
                    database_session, processing_job_id=processing_job.id
                )
            ],
            created_at=processing_job.created_at,
            updated_at=processing_job.updated_at,
        )
        for processing_job in processing_jobs
    ]


@router.post(
    "/api/floor-plans/{floor_plan_id}/process",
    response_model=ProcessingJobStartResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def start_floor_plan_processing_endpoint(
    floor_plan_id: Annotated[int, Path(gt=0)],
    request: Request,
    drawing_selection: Annotated[DrawingRegionProcessingRequest | None, Body()] = None,
    page_numbers: Annotated[list[int] | None, Query(max_length=128)] = None,
    experimental_pull_station: bool = False,
    experimental_symbol_detector: bool = False,
    experimental_linked_legend_detector: bool = False,
    current_user: User = Depends(require_roles("DESIGNER")),
    database_session: Session = Depends(get_db),
) -> ProcessingJobStartResponse:
    try:
        if drawing_selection is not None:
            if page_numbers is not None or any((experimental_pull_station, experimental_symbol_detector,
                                                experimental_linked_legend_detector)):
                raise DrawingSelectionError("DRAWING_SELECTION_MODE_CONFLICT")
            processing_job = start_drawing_region_processing(database_session, current_user=current_user,
                floor_plan_id=floor_plan_id, request=drawing_selection, settings=request.app.state.settings)
        else:
            processing_job = start_floor_plan_processing(
                database_session,
                current_user=current_user,
                floor_plan_id=floor_plan_id,
                page_numbers=page_numbers,
                experimental_pull_station=experimental_pull_station,
                experimental_symbol_detector=experimental_symbol_detector,
                experimental_linked_legend_detector=experimental_linked_legend_detector,
                settings=request.app.state.settings,
            )
        database_session.commit()
    except DrawingSelectionError as error:
        database_session.rollback()
        raise _api_error(status_code=(409 if error.code.endswith("CONFLICT") else
                                     404 if error.code.endswith("NOT_FOUND") else
                                     403 if error.code.endswith("FORBIDDEN") else 422),
            code=error.code, message="The drawing selection is invalid or unavailable for development processing.") from None
    except FloorPlanNotFoundError:
        database_session.rollback()
        raise _api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="FLOOR_PLAN_NOT_FOUND",
            message="The requested floor plan was not found.",
        ) from None
    except ActiveProcessingJobError as error:
        database_session.rollback()
        raise _api_error(
            status_code=status.HTTP_409_CONFLICT,
            code="PROCESSING_JOB_ALREADY_ACTIVE",
            message="A processing job is already active for this floor plan.",
            details={"job_id": error.job_id},
        ) from None
    except PageSelectionError as error:
        database_session.rollback()
        raise _api_error(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code=error.code,
            message="The requested processing page selection is invalid.",
        ) from None
    except (ExperimentalLocatorUnavailable, ExperimentalDetectorUnavailable) as error:
        database_session.rollback()
        raise _api_error(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code=str(error),
            message="The development-only detector is unavailable.",
        ) from None
    except SQLAlchemyError:
        database_session.rollback()
        raise _api_error(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="PROCESSING_JOB_CREATION_FAILED",
            message="The processing job could not be created.",
        ) from None

    return ProcessingJobStartResponse(
        job_id=processing_job.id,
        status=processing_job.status,
    )


@router.get(
    "/api/processing-jobs/{job_id}",
    response_model=ProcessingJobStatusResponse,
    status_code=status.HTTP_200_OK,
)
def get_processing_job_status_endpoint(
    job_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("ADMIN", "DESIGNER")),
    database_session: Session = Depends(get_db),
) -> ProcessingJobStatusResponse:
    try:
        processing_job = get_accessible_processing_job(
            database_session,
            current_user=current_user,
            job_id=job_id,
        )
    except ProcessingJobNotFoundError:
        raise _api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="PROCESSING_JOB_NOT_FOUND",
            message="The requested processing job was not found.",
        ) from None
    except SQLAlchemyError:
        database_session.rollback()
        raise _api_error(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="PROCESSING_JOB_STATUS_FAILED",
            message="The processing job status could not be loaded.",
        ) from None

    return ProcessingJobStatusResponse(
        job_id=processing_job.id,
        type=processing_job.job_type,
        status=processing_job.status,
        progress=processing_job.progress,
        error_message=get_safe_processing_error_message(processing_job, database_session),
        source_connectivity=job_connectivity_summary(database_session,job_id=processing_job.id),
        page_outcomes=[
            ProcessingPageOutcomeResponse(
                page_number=row.page_number,
                selection_state=row.selection_state,
                status=row.status,
                progress=row.progress,
                failure_code=row.failure_code,
                candidate_run_id=row.candidate_run_id,
            )
            for row in list_page_outcomes(database_session, processing_job_id=processing_job.id)
        ],
    )


@router.post(
    "/api/processing-jobs/{job_id}/cancel",
    response_model=ProcessingJobCancellationResponse,
    status_code=status.HTTP_200_OK,
)
def cancel_processing_job_endpoint(
    job_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    database_session: Session = Depends(get_db),
) -> ProcessingJobCancellationResponse:
    try:
        result = request_processing_cancellation(
            database_session,
            current_user=current_user,
            job_id=job_id,
        )
    except ProcessingExecutionError as error:
        if error.code == "PROCESSING_JOB_NOT_FOUND":
            raise _api_error(
                status_code=status.HTTP_404_NOT_FOUND,
                code="PROCESSING_JOB_NOT_FOUND",
                message="The requested processing job was not found.",
            ) from None
        if error.code == "PROCESSING_JOB_NOT_CANCELLABLE":
            raise _api_error(
                status_code=status.HTTP_409_CONFLICT,
                code="PROCESSING_JOB_NOT_CANCELLABLE",
                message="The processing job is already terminal.",
            ) from None
        raise _api_error(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="PROCESSING_JOB_CANCELLATION_FAILED",
            message="The cancellation request could not be recorded.",
        ) from None
    return ProcessingJobCancellationResponse(
        job_id=result.job_id,
        status=result.status,
        cancellation_mode=result.mode,
    )
