from sqlalchemy.orm import Session
from sqlalchemy import select

from app.models import ProcessingJob, ProcessingJobAttempt, User
from app.repositories.floor_plan_repository import (
    find_floor_plan_by_id,
    find_floor_plan_by_id_and_owner,
    find_owned_floor_plan_for_update,
)
from app.repositories.processing_job_repository import (
    add_processing_job,
    find_active_processing_job,
    find_processing_job_by_id,
    find_processing_job_by_id_and_owner,
    list_processing_jobs_for_floor_plan,
    update_processing_job_to_failed,
)
from app.services.interpretation_page_outcome_service import (
    configure_page_outcomes,
    list_pages_for_floor_plan,
    PageSelectionError,
)


FLOOR_PLAN_ANALYSIS_JOB_TYPE = "floor_plan_analysis"
ACTIVE_PROCESSING_JOB_STATUSES = ("queued", "processing")
SAFE_PROCESSING_FAILURE_MESSAGE = "Floor-plan processing could not be started."
SAFE_PROCESSING_STATUS_ERROR_MESSAGE = "Floor-plan processing failed."
PROCESSING_FAILURE_GUIDANCE = {
    'PROCESSING_CONFIGURATION_CONFLICT': 'Analysis settings changed. Use Retry analysis to start with the current detector settings.',
    'NORMALIZED_IMAGE_INVALID': 'The analysis image could not be read. Retry analysis to rebuild it from the preserved original.',
    'ORIGINAL_INTEGRITY_FAILED': 'The original file does not match its upload record. Upload an intact copy of the floor plan.',
    'MODEL_UNAVAILABLE': 'The detector is unavailable. Ask Admin to check its installation, then retry analysis.',
    'MODEL_TIMEOUT': 'The detector exceeded its time limit. Retry analysis; if it repeats, ask Admin to check processing resources.',
    'PROCESSING_RESOURCE_LIMIT': 'Analysis exceeded available processing resources. Ask Admin to check memory and retry analysis.',
    'INTERPRETATION_OUTPUT_INVALID': 'The detector produced results that could not be validated. Ask Admin to inspect this analysis before retrying.',
}
DEFAULT_PROCESSING_JOB_HISTORY_LIMIT = 50
MAXIMUM_PROCESSING_JOB_HISTORY_LIMIT = 100


class FloorPlanNotFoundError(RuntimeError):
    """Raised when an owned floor plan is absent or inaccessible."""


class ActiveProcessingJobError(RuntimeError):
    """Raised when an authorized floor plan already has an active job."""

    def __init__(self, job_id: int) -> None:
        self.job_id = job_id
        super().__init__("An active processing job already exists.")


class ProcessingJobNotFoundError(RuntimeError):
    """Raised when a processing job is absent or inaccessible."""


def list_accessible_processing_jobs(
    database_session: Session,
    *,
    current_user: User,
    floor_plan_id: int,
    limit: int = DEFAULT_PROCESSING_JOB_HISTORY_LIMIT,
) -> list[ProcessingJob]:
    role_name = current_user.role.name
    if role_name == "DESIGNER":
        floor_plan = find_floor_plan_by_id_and_owner(
            database_session,
            floor_plan_id=floor_plan_id,
            owner_id=current_user.id,
        )
    elif role_name == "ADMIN":
        floor_plan = find_floor_plan_by_id(
            database_session,
            floor_plan_id=floor_plan_id,
        )
    else:
        raise ValueError("The current role cannot access processing jobs.")

    if floor_plan is None:
        raise FloorPlanNotFoundError
    return list_processing_jobs_for_floor_plan(
        database_session,
        floor_plan_id=floor_plan.id,
        job_type=(FLOOR_PLAN_ANALYSIS_JOB_TYPE, 'manual_drawing'),
        limit=limit,
    )


def get_accessible_processing_job(
    database_session: Session,
    *,
    current_user: User,
    job_id: int,
) -> ProcessingJob:
    role_name = current_user.role.name
    if role_name == "DESIGNER":
        processing_job = find_processing_job_by_id_and_owner(
            database_session,
            job_id=job_id,
            owner_id=current_user.id,
        )
    elif role_name == "ADMIN":
        processing_job = find_processing_job_by_id(
            database_session,
            job_id=job_id,
        )
    else:
        raise ValueError("The current role cannot access processing jobs.")

    if processing_job is None:
        raise ProcessingJobNotFoundError
    return processing_job


def get_safe_processing_error_message(
    processing_job: ProcessingJob,
    database_session: Session | None = None,
) -> str | None:
    if processing_job.status == "failed":
        if database_session is not None:
            attempt = database_session.scalar(select(ProcessingJobAttempt)
                .where(ProcessingJobAttempt.processing_job_id == processing_job.id)
                .order_by(ProcessingJobAttempt.id.desc()).limit(1))
            if attempt is not None:
                guidance = PROCESSING_FAILURE_GUIDANCE.get(attempt.failure_code)
                if guidance:
                    return f'{guidance} Analysis #{processing_job.id}.'
                stage = {
                    'claimed': 'starting the analysis',
                    'source_preparation': 'preparing the source image',
                    'normalization': 'normalizing the image',
                    'geometry_evidence': 'extracting walls and rooms',
                    'symbol_evidence': 'extracting floor-plan features',
                    'persistence': 'saving analysis results',
                }.get(attempt.stage, 'processing the floor plan')
                return f'Analysis stopped while {stage}. Retry analysis; if it repeats, contact Admin and quote analysis #{processing_job.id}.'
        return SAFE_PROCESSING_STATUS_ERROR_MESSAGE
    return None


def start_floor_plan_processing(
    database_session: Session,
    *,
    current_user: User,
    floor_plan_id: int,
    page_numbers: list[int] | None = None,
    experimental_pull_station: bool = False,
    experimental_symbol_detector: bool = False,
    experimental_linked_legend_detector: bool = False,
    settings=None,
) -> ProcessingJob:
    floor_plan = find_owned_floor_plan_for_update(
        database_session,
        floor_plan_id=floor_plan_id,
        owner_id=current_user.id,
    )
    if floor_plan is None:
        raise FloorPlanNotFoundError
    if database_session.scalar(select(ProcessingJob.id).where(ProcessingJob.floor_plan_id == floor_plan_id,
            ProcessingJob.job_type == 'manual_drawing').limit(1)) is not None:
        raise PageSelectionError('MANUAL_WORKSPACE_NO_ANALYSIS')
    if sum((experimental_pull_station, experimental_symbol_detector,
            experimental_linked_legend_detector)) > 1:
        raise PageSelectionError("EXPERIMENTAL_MODE_CONFLICT")
    if experimental_pull_station or experimental_symbol_detector or experimental_linked_legend_detector:
        if page_numbers is None or len(page_numbers) != 1:
            raise PageSelectionError("EXPERIMENTAL_PAGE_SELECTION_REQUIRED")
        from app.core.config import get_settings
        from app.services.interpretation_release_service import current_runtime_release
        if (settings or get_settings()).app_env != "development" or current_runtime_release(database_session) is not None:
            raise PageSelectionError("EXPERIMENTAL_LOCATOR_DISABLED")
        if experimental_pull_station:
            from app.ai.floor_plan_interpretation.experimental_pull_station import LOCAL_SOURCE, source_digest
            source_digest(LOCAL_SOURCE)
        else:
            from app.ai.floor_plan_interpretation.experimental_symbol_detector import (
                verify_artifacts, verify_linked_artifacts,
            )
            (verify_linked_artifacts if experimental_linked_legend_detector else verify_artifacts)()

    active_job = find_active_processing_job(
        database_session,
        floor_plan_id=floor_plan.id,
        job_type=FLOOR_PLAN_ANALYSIS_JOB_TYPE,
        active_statuses=ACTIVE_PROCESSING_JOB_STATUSES,
    )
    if active_job is not None:
        raise ActiveProcessingJobError(active_job.id)

    processing_job = ProcessingJob(
        floor_plan_id=floor_plan.id,
        job_type=FLOOR_PLAN_ANALYSIS_JOB_TYPE,
    )
    processing_job = add_processing_job(database_session, processing_job)
    pages = list_pages_for_floor_plan(
        database_session, floor_plan_id=processing_job.floor_plan_id
    )
    if pages or page_numbers is not None:
        try:
            outcomes = configure_page_outcomes(
                database_session,
                processing_job=processing_job,
                page_numbers=page_numbers,
            )
            if not any((experimental_pull_station, experimental_symbol_detector,
                        experimental_linked_legend_detector)):
                from app.core.config import get_settings
                from app.services.interpretation_release_service import current_runtime_release
                runtime_settings = settings or get_settings()
                if (runtime_settings.app_env == "development"
                        and runtime_settings.local_vlm_runtime_url is None
                        and runtime_settings.local_vlm_model_path is None
                        and current_runtime_release(database_session) is None):
                    from app.ai.floor_plan_interpretation import multiclass_symbol_detector as multiclass
                    multiclass.verify_artifacts()
                    for outcome in outcomes:
                        outcome.provider = multiclass.PROVIDER
                        outcome.model_release_id = multiclass.PROVIDER
                        outcome.configuration_sha256 = multiclass.configuration_sha256()
            if experimental_pull_station:
                from app.ai.floor_plan_interpretation.experimental_pull_station import PROVIDER, configuration_sha256
                for outcome in outcomes:
                    outcome.provider = PROVIDER
                    outcome.model_release_id = PROVIDER
                    outcome.configuration_sha256 = configuration_sha256()
            if experimental_symbol_detector:
                from app.ai.floor_plan_interpretation.experimental_symbol_detector import PROVIDER, configuration_sha256
                for outcome in outcomes:
                    outcome.provider = PROVIDER
                    outcome.model_release_id = PROVIDER
                    outcome.configuration_sha256 = configuration_sha256()
            if experimental_linked_legend_detector:
                from app.ai.floor_plan_interpretation.experimental_symbol_detector import (
                    LINKED_PROVIDER, linked_configuration_sha256,
                )
                for outcome in outcomes:
                    outcome.provider = LINKED_PROVIDER
                    outcome.model_release_id = LINKED_PROVIDER
                    outcome.configuration_sha256 = linked_configuration_sha256()
        except PageSelectionError:
            raise
    return processing_job


def mark_processing_job_failed(
    database_session: Session,
    *,
    processing_job: ProcessingJob,
) -> ProcessingJob:
    return update_processing_job_to_failed(
        database_session,
        processing_job=processing_job,
        error_message=SAFE_PROCESSING_FAILURE_MESSAGE,
    )
