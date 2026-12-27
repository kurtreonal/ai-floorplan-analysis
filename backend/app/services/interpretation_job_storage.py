"""The job side of reading a plan: its claim, its stored pictures, its result and its failure."""
from __future__ import annotations

from datetime import UTC, datetime
from hashlib import sha256
from uuid import uuid4
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_max_upload_size_bytes, get_processed_directory, get_upload_directory
from app.models import FloorPlan, FloorPlanPage, FloorPlanSource, InterpretationPageOutcome, ProcessingJob
from app.repositories.floor_plan_interpretation_repository import add_run, find_by_processing_job
from app.repositories.processing_execution_repository import find_cancellation, lock_attempt, lock_processing_job
from app.services.image_normalization import normalize_image
from app.services.pdf_conversion import convert_pdf_page
from app.services.processing_artifact_service import (
    ProcessingArtifactError, register_processing_artifact, resolve_trusted_processing_artifact,
)
from app.services.processing_execution_service import (
    ProcessingExecutionError, finish_processing_attempt, heartbeat_processing_attempt,
)
from app.services.interpretation_page_outcome_service import has_open_selected_pages
from app.services.source_identity import resolve_stored_original
from app.services.drawing_selection_service import trusted_selection_source


# Deterministic OpenCV pipeline plus the trained YOLO detector providers below.
PROVIDER = "demo_cv_baseline"
LEASE_SECONDS = 300
SAFE_ERROR_MESSAGE = "The interpretation processing job could not be completed."


class InterpretationProcessingError(RuntimeError):
    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(SAFE_ERROR_MESSAGE)


def page_outcome_failure_status(error_code: str) -> str:
    """Map a sanitized processing error to its durable page terminal state."""
    if error_code == "PROCESSING_CANCELLED":
        return "cancelled"
    if "TIMEOUT" in error_code or error_code == "MODEL_TIMEOUT":
        return "timeout"
    return "failed"


def _context(session: Session, job_id: int, page_number: int | None = None):
    predicates = [
        ProcessingJob.id == job_id,
        ProcessingJob.job_type == "floor_plan_analysis",
    ]
    if page_number is not None:
        predicates.append(FloorPlanPage.page_number == page_number)
    rows = session.execute(
        select(ProcessingJob, FloorPlan, FloorPlanSource, FloorPlanPage)
        .join(FloorPlan, ProcessingJob.floor_plan_id == FloorPlan.id)
        .join(FloorPlanSource, FloorPlanSource.floor_plan_id == FloorPlan.id)
        .join(FloorPlanPage, FloorPlanPage.floor_plan_source_id == FloorPlanSource.id)
        .where(*predicates)
    ).all()
    if not rows:
        raise InterpretationProcessingError("PROCESSING_CONTEXT_NOT_FOUND")
    if len(rows) != 1:
        # Until the explicit page selection/outcome ledger is connected, never
        # present a page-one candidate as successful whole-document processing.
        raise InterpretationProcessingError("MULTIPAGE_SELECTION_REQUIRED")
    return rows[0]


def _heartbeat(
    session: Session,
    *,
    attempt_id: int,
    worker_identity: str,
    stage: str,
) -> None:
    try:
        cancellation_requested = heartbeat_processing_attempt(
            session,attempt_id=attempt_id,worker_identity=worker_identity,
            stage=stage,lease_seconds=LEASE_SECONDS)
    except ProcessingExecutionError as error:
        raise InterpretationProcessingError(error.code) from None
    if cancellation_requested:
        # The failure fence acknowledges cancellation together with page state.
        raise InterpretationProcessingError("PROCESSING_CANCELLED")


def _registered_artifact(
    session: Session,
    *,
    job: ProcessingJob,
    floor_plan: FloorPlan,
    source_manifest: FloorPlanSource,
    settings: Settings,
    page: FloorPlanPage,
    drawing_selection=None,
):
    processed_directory = get_processed_directory(settings)
    try:
        return resolve_trusted_processing_artifact(
            session,
            floor_plan_id=floor_plan.id,
            processing_job_id=job.id,
            artifact_kind="normalized_image",
            processed_directory=processed_directory,
            floor_plan_page_id=page.id,
        )
    except ProcessingArtifactError:
        pass

    upload_directory = get_upload_directory(settings)
    original = resolve_stored_original(upload_directory, floor_plan.storage_path)
    size = original.stat().st_size
    if (
        size != floor_plan.file_size
        or size <= 0
        or size > get_max_upload_size_bytes(settings)
    ):
        raise InterpretationProcessingError("ORIGINAL_INTEGRITY_FAILED")
    digest = sha256()
    with original.open("rb") as source_file:
        for chunk in iter(lambda: source_file.read(1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != source_manifest.original_sha256:
        raise InterpretationProcessingError("ORIGINAL_INTEGRITY_FAILED")
    # Database resets and a crash between file creation and registration can
    # leave historical files at an otherwise valid job/page path. Do not trust
    # or overwrite unregistered pixels. Every new preparation gets a private
    # namespace; registered artifacts are still reused only after hash checks.
    preparation_directory = processed_directory / "interpretation-runs" / uuid4().hex
    if drawing_selection is not None:
        source_artifact = trusted_selection_source(session, selection=drawing_selection,
            job=job, page=page, settings=settings)
        # Copy the exact full-page pixels seen by the reviewer, not a newly
        # rendered/resized PDF or a crop masquerading as the entire page.
        preparation_directory.mkdir(parents=True, exist_ok=False)
        selected_path = preparation_directory / "normalized.png"
        with selected_path.open("xb") as output:
            output.write(source_artifact.content)
        register_processing_artifact(session, processing_job=job, floor_plan_id=floor_plan.id,
            page_number=page.page_number, artifact_kind="normalized_image",
            processed_directory=processed_directory,
            relative_path=selected_path.relative_to(processed_directory.resolve()).as_posix(),
            mime_type="image/png")
        session.commit()
        return resolve_trusted_processing_artifact(session, floor_plan_id=floor_plan.id,
            processing_job_id=job.id, floor_plan_page_id=page.id, artifact_kind="normalized_image",
            processed_directory=processed_directory)
    if floor_plan.mime_type == "application/pdf":
        try:
            rendered = resolve_trusted_processing_artifact(
                session,
                floor_plan_id=floor_plan.id,
                processing_job_id=job.id,
                artifact_kind="pdf_page",
                processed_directory=processed_directory,
                floor_plan_page_id=page.id,
            )
            render_path = rendered.absolute_path
        except ProcessingArtifactError:
            converted = convert_pdf_page(
                source_path=original,
                processed_directory=preparation_directory,
                floor_plan_id=floor_plan.id,
                processing_job_id=job.id,
                page_number=page.page_number,
            )
            register_processing_artifact(
                session,
                processing_job=job,
                floor_plan_id=floor_plan.id,
                page_number=page.page_number,
                artifact_kind="pdf_page",
                processed_directory=processed_directory,
                relative_path=converted.absolute_output_path.relative_to(
                    processed_directory.resolve()).as_posix(),
                mime_type=converted.mime_type,
            )
            session.commit()
            render_path = converted.absolute_output_path
        source_path = render_path
        source_mime_type = "image/png"
    else:
        source_path = original
        source_mime_type = floor_plan.mime_type

    normalized = normalize_image(
        source_path=source_path,
        source_mime_type=source_mime_type,
        processed_directory=preparation_directory,
        floor_plan_id=floor_plan.id,
        processing_job_id=job.id,
        page_number=page.page_number,
    )
    register_processing_artifact(
        session,
        processing_job=job,
        floor_plan_id=floor_plan.id,
        page_number=page.page_number,
        artifact_kind="normalized_image",
        processed_directory=processed_directory,
        relative_path=normalized.absolute_output_path.relative_to(
            processed_directory.resolve()).as_posix(),
        mime_type=normalized.output_mime_type,
    )
    session.commit()
    return resolve_trusted_processing_artifact(
        session,
        floor_plan_id=floor_plan.id,
        processing_job_id=job.id,
        artifact_kind="normalized_image",
        processed_directory=processed_directory,
        floor_plan_page_id=page.id,
    )


def _persist_fenced_run(session, *, claim, worker_identity, run, page_outcome=None, provider=PROVIDER):
    """Publish output and acknowledge success under the same PRE9 row locks.

    Never commit candidate output before checking lease ownership/cancellation.
    The PRE9 completion operation commits both the candidate and acknowledgment.
    """
    try:
        job = lock_processing_job(session, job_id=claim.job_id)
        attempt = lock_attempt(session, attempt_id=claim.attempt_id)
        if (
            job is None or attempt is None or job.status != "processing"
            or attempt.processing_job_id != claim.job_id
            or attempt.worker_identity != worker_identity
            or attempt.status != "active" or attempt.active_marker is not True
        ):
            raise InterpretationProcessingError("PROCESSING_ATTEMPT_NOT_ACTIVE")
        if attempt.lease_expires_at <= datetime.now(UTC).replace(tzinfo=None):
            raise InterpretationProcessingError("PROCESSING_LEASE_EXPIRED")
        if find_cancellation(session, job_id=claim.job_id) is not None:
            raise InterpretationProcessingError("PROCESSING_CANCELLED")
        existing = find_by_processing_job(session, processing_job_id=claim.job_id,
                                          floor_plan_page_id=run.floor_plan_page_id)
        if existing is not None:
            if existing.provider != provider:
                raise InterpretationProcessingError("PROCESSING_PROVIDER_CONFLICT")
            result = existing
        else:
            result = add_run(session, run)
        if page_outcome is not None:
            page_outcome = session.scalar(
                select(InterpretationPageOutcome)
                .where(InterpretationPageOutcome.id == page_outcome.id)
                .with_for_update()
            )
            if page_outcome is None:
                raise InterpretationProcessingError("PROCESSING_PAGE_OUTCOME_NOT_FOUND")
            page_outcome.status = "completed"
            page_outcome.progress = 100
            page_outcome.candidate_run_id = result.candidate_run_id
            page_outcome.source_artifact_id = result.source_artifact_id
        session.flush()
        if page_outcome is None:
            finish_processing_attempt(
                session, attempt_id=claim.attempt_id,
                worker_identity=worker_identity, outcome="succeeded",
            )
        else:
            finish_processing_attempt(
                session, attempt_id=claim.attempt_id,
                worker_identity=worker_identity, outcome="succeeded",
                complete_job=not has_open_selected_pages(session, processing_job_id=claim.job_id),
            )
        return result
    except Exception:
        session.rollback()
        raise


def _finish_fenced_failure(session, *, claim, worker_identity, page_outcome, failure_code):
    """Finish only the current lease's page; a late worker cannot change its successor."""
    try:
        job = lock_processing_job(session, job_id=claim.job_id)
        attempt = lock_attempt(session, attempt_id=claim.attempt_id)
        if (
            job is None or attempt is None or job.status != "processing"
            or attempt.processing_job_id != claim.job_id
            or attempt.worker_identity != worker_identity
            or attempt.status != "active" or attempt.active_marker is not True
            or attempt.lease_expires_at <= datetime.now(UTC).replace(tzinfo=None)
        ):
            raise InterpretationProcessingError("PROCESSING_ATTEMPT_NOT_ACTIVE")
        cancelled = find_cancellation(session, job_id=claim.job_id) is not None
        code = "PROCESSING_CANCELLED" if cancelled else failure_code
        if page_outcome is not None:
            page = session.scalar(select(InterpretationPageOutcome)
                .where(InterpretationPageOutcome.id == page_outcome.id).with_for_update())
            if (page is None or page.processing_job_id != claim.job_id
                    or page.selection_state != "selected" or page.status != "processing"):
                raise InterpretationProcessingError("PROCESSING_PAGE_OUTCOME_NOT_ACTIVE")
            page.status = page_outcome_failure_status(code)
            page.progress = 100
            page.failure_code = code
            session.flush()
        remaining = has_open_selected_pages(session, processing_job_id=claim.job_id)
        # No earlier commit: terminal page and attempt acknowledgment are atomic
        # under the same job/attempt locks used by the candidate publication fence.
        finish_processing_attempt(session, attempt_id=claim.attempt_id,
            worker_identity=worker_identity, outcome="cancelled" if cancelled else "failed",
            failure_code=None if cancelled else code, complete_job=not remaining)
    except Exception:
        # Preserve the original processing error, including stale lease rejection.
        session.rollback()
