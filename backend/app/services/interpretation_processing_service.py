from __future__ import annotations

from datetime import UTC, datetime
from hashlib import sha256
from io import BytesIO
import json
import logging
from pathlib import Path
import re
from uuid import uuid4
from pydantic import ValidationError

import cv2
import numpy as np
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.floor_plan_interpretation.candidate import CandidateHostProvenance, CandidateWarning, InferenceParameter, build_candidate_envelope
from app.ai.floor_plan_interpretation import interpret_floor_plan_demo
from app.ai.floor_plan_interpretation.demo_cv import EVIDENCE_VERSION as CV_EVIDENCE_VERSION, preprocessing_configuration,DemoCVError, with_final_wall_rooms
from app.ai.floor_plan_interpretation.chromatic_walls import CONFIGURATION as CHROMATIC_CONFIGURATION, with_chromatic_wall_evidence
from app.ai.floor_plan_interpretation.switch_semantics import with_switch_gang_proposals
from app.ai.floor_plan_interpretation.automatic_wiring import (
    EVIDENCE_VERSION as WIRING_EVIDENCE_VERSION, with_automatic_wiring, with_fixture_wall_conflicts,
)
from app.ai.floor_plan_interpretation import multiclass_symbol_detector as multiclass
from app.ai.floor_plan_interpretation.experimental_pull_station import (
    ExperimentalLocatorUnavailable, LOCAL_SOURCE,
    PROVIDER as EXPERIMENTAL_PROVIDER, THRESHOLD as EXPERIMENTAL_THRESHOLD,
    locate, with_pull_station_proposals,
)
from app.ai.floor_plan_interpretation.experimental_symbol_detector import (
    BASE_SHA256 as TRAINED_BASE_SHA256,
    CHECKPOINT_SHA256 as TRAINED_CHECKPOINT_SHA256,
    DATASET_SHA256 as TRAINED_DATASET_SHA256,
    LINKED_CHECKPOINT_SHA256, LINKED_DATASET_SHA256, LINKED_PROVIDER,
    ExperimentalDetectorUnavailable,
    PROVIDER as TRAINED_PROVIDER,
    THRESHOLD as TRAINED_THRESHOLD,
    locate as locate_trained_symbols,
    with_trained_symbol_proposals,
)
from app.ai.floor_plan_interpretation.preparation import prepare_page_context
from app.ai.floor_plan_interpretation.drawing_region import interpret_drawing_region, restore_region_predictions
from app.ai.local_model_gateway import (
    GatewayInferenceRequest,
    LocalGatewayConfig,
    LocalModelGateway,
    LoopbackHTTPVLMAdapter,
)
from app.ai.local_model_gateway.diagnostics import GatewayError, GatewayTimeoutError
from app.core.config import (
    REPOSITORY_ROOT,
    Settings,
    get_max_upload_size_bytes,
    get_processed_directory,
    get_upload_directory,
)
from app.models import (
    FloorPlan,
    FloorPlanInterpretationRun,
    FloorPlanPage,
    FloorPlanSource,
    InterpretationPageOutcome,
    ProcessingJob,
)
from app.repositories.floor_plan_interpretation_repository import (
    add_run,
    find_by_processing_job,
)
from app.repositories.processing_execution_repository import (
    find_cancellation,
    lock_attempt,
    lock_processing_job,
)
from app.services.image_normalization import normalize_image
from app.services.pdf_conversion import convert_pdf_page
from app.services.processing_artifact_service import (
    ProcessingArtifactError,
    register_processing_artifact,
    resolve_trusted_processing_artifact,
)
from app.services.processing_execution_service import (
    ProcessingExecutionError,
    claim_processing_job,
    finish_processing_attempt,
    heartbeat_processing_attempt,
)
from app.services.interpretation_page_outcome_service import (
    PageSelectionError,
    configure_page_outcomes,
    has_open_selected_pages,
    next_selected_page,
    list_page_outcomes,
    list_pages_for_floor_plan,
    requeue_retryable_pages,
)
from app.services.interpretation_job_configuration_service import (
    InterpretationConfigurationError,
    pin_job_configuration,
)
from app.services.interpretation_release_service import MANUAL_REVIEW_PROVIDER
from app.services.source_identity import resolve_stored_original
from app.services.drawing_selection_service import (
    DrawingSelectionError, load_drawing_selection, selection_region, trusted_selection_source,
)
from app.services.pdf_source_evidence_service import prepare_pdf_source_evidence
from app.ai.floor_plan_interpretation.pdf_evidence import PdfEvidenceError, PrimitiveIndex
from app.ai.floor_plan_interpretation.pdf_wall_evidence import with_pdf_wall_evidence, VERSION as PDF_WALL_VERSION
from app.ai.floor_plan_interpretation.pdf_wall_recognition import with_pdf_wall_recognition, VERSION as PDF_WALL_RECOGNITION_VERSION
from app.ai.floor_plan_interpretation.pdf_observed_wiring import with_pdf_observed_wiring, VERSION as PDF_WIRING_RECOGNITION_VERSION
from app.ai.floor_plan_interpretation.scoped_analysis import merge_view_payloads,failed_geometry_payload,failed_wiring_payload
from app.services.wiring_recovery_service import recover_worker_wiring


# This path currently executes deterministic OpenCV, not a model gateway.
# Keep provenance honest until a separately verified VLM provider is connected.
PROVIDER = "demo_cv_baseline"
LOCAL_PROVIDER = "local_vlm_gateway"
LEASE_SECONDS = 300
SAFE_ERROR_MESSAGE = "The interpretation processing job could not be completed."
_GATEWAY_CACHE: dict[tuple[object, ...], LocalModelGateway] = {}
logger = logging.getLogger(__name__)


def _interpret_cv_scope(rgb, *, region, experimental, trained, general, linked, pdf_index=None):
    """Run ALL evidence stages under one view identity before any merging."""
    def geometry(image,**kwargs):
        try:return interpret_floor_plan_demo(image,**kwargs)
        except DemoCVError as error:
            if error.code!='INFERENCE_FAILED':raise
            return failed_geometry_payload(image.shape[1],image.shape[0])
    payload = (interpret_drawing_region(rgb, region=region,
               interpreter=lambda image: geometry(image,selected_drawing=True))
               if region is not None else geometry(rgb))
    if experimental:
        try:
            payload = with_pull_station_proposals(payload, locate(rgb, LOCAL_SOURCE))
        except ExperimentalLocatorUnavailable as error:
            raise InterpretationProcessingError(str(error)) from None
    if trained:
        try:
            if general:
                detector_rgb = (rgb[region.y:region.y + region.height, region.x:region.x + region.width].copy()
                                if region is not None else rgb)
                proposals, truncated = multiclass.locate(detector_rgb)
                if region is not None:
                    proposals = restore_region_predictions(proposals, region=region,source_plane=payload.source_plane)
                payload = multiclass.with_proposals(payload, proposals, truncated)
            else:
                proposals, truncated = locate_trained_symbols(rgb, linked=True) if linked else locate_trained_symbols(rgb)
                payload = with_trained_symbol_proposals(payload, proposals, truncated, linked=True) if linked else with_trained_symbol_proposals(payload, proposals, truncated)
        except ExperimentalDetectorUnavailable as error:
            raise InterpretationProcessingError(str(error)) from None
    if region is not None:
        # Trained score/overview evidence stays intact; retain the view identity too.
        plan_refs=tuple(f'region:{r.id}' for r in payload.regions if r.kind=='plan_region')
        symbols=tuple(s.model_copy(update={'evidence_refs':tuple(sorted(set(s.evidence_refs+plan_refs)))})
                      for s in payload.symbols.items)
        payload=type(payload).model_validate(payload.model_copy(update={
            'symbols':payload.symbols.model_copy(update={'items':symbols})}).model_dump())
    payload = with_switch_gang_proposals(payload)
    payload = with_chromatic_wall_evidence(payload, rgb)
    payload = with_fixture_wall_conflicts(payload)
    if pdf_index is not None:
        payload=with_pdf_wall_evidence(payload,rgb,pdf_index)
        payload=with_pdf_wall_recognition(payload,rgb,pdf_index)
    payload = with_final_wall_rooms(payload)
    try:payload=with_automatic_wiring(payload, rgb)
    except (ValueError,RuntimeError,cv2.error):payload=failed_wiring_payload(payload)
    payload=with_pdf_observed_wiring(payload,rgb,pdf_index) if pdf_index is not None else payload
    from app.ai.ocr.dimensions import with_dimension_ocr
    try:return with_dimension_ocr(payload,rgb,region=region)
    except (ValueError,cv2.error):return payload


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


def _decode_rgb(content: bytes) -> np.ndarray:
    try:
        with Image.open(BytesIO(content)) as image:
            if image.format != "PNG":
                raise ValueError
            rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
            # Preserve pre-annotation pixels for every evidence provider. Any
            # provider needing an editable raster must explicitly make a copy;
            # rendered detection/review overlays must never feed wiring CV.
            rgb.setflags(write=False)
    except Exception:
        raise InterpretationProcessingError("NORMALIZED_IMAGE_INVALID") from None
    return rgb


def _safe_release(value: str | None, fallback: str) -> str:
    candidate = re.sub(r"[^a-z0-9_-]+", "-", (value or "").strip().lower()).strip("-")
    return candidate[:128] or fallback


def _configured_local_gateway(settings: Settings) -> tuple[LocalModelGateway, LocalGatewayConfig] | None:
    """Build/cache the U8 gateway only when an administrator configured it.

    No configured runtime is a normal unavailable state.  The deterministic
    OpenCV demo remains explicitly identified as such for the local demo; it
    is never mislabeled as VLM inference.
    """
    runtime_url = getattr(settings, "local_vlm_runtime_url", None)
    model_path = getattr(settings, "local_vlm_model_path", None)
    adapter_path = getattr(settings, "local_vlm_adapter_path", None)
    if runtime_url is None and model_path is None:
        return None
    if runtime_url is None:
        raise InterpretationProcessingError("MODEL_UNAVAILABLE")
    resolved_model_path = None if model_path is None else Path(model_path)
    if resolved_model_path is not None and not resolved_model_path.is_absolute():
        resolved_model_path = (REPOSITORY_ROOT / resolved_model_path).resolve(strict=False)
    if resolved_model_path is not None and not resolved_model_path.is_file():
        raise InterpretationProcessingError("MODEL_UNAVAILABLE")
    resolved_adapter_path = None if adapter_path is None else Path(adapter_path)
    if resolved_adapter_path is not None and not resolved_adapter_path.is_absolute():
        resolved_adapter_path = (REPOSITORY_ROOT / resolved_adapter_path).resolve(strict=False)
    config = LocalGatewayConfig(
        model_name=getattr(settings, "local_vlm_model_name", "Qwen2.5-VL-7B-Instruct"),
        model_revision=getattr(settings, "local_vlm_model_revision", "unconfigured"),
        model_path=resolved_model_path,
        adapter_path=resolved_adapter_path,
        runtime_url=runtime_url,
        timeout_seconds=getattr(settings, "local_vlm_timeout_seconds", 60.0),
        diagnostics_directory=Path("storage/diagnostics"),
    )
    key = (
        config.model_name,
        config.model_revision,
        str(config.model_path) if config.model_path else None,
        str(config.adapter_path) if config.adapter_path else None,
        config.runtime_url,
        config.timeout_seconds,
    )
    gateway = _GATEWAY_CACHE.get(key)
    if gateway is None:
        gateway = LocalModelGateway(config, LoopbackHTTPVLMAdapter(config))
        _GATEWAY_CACHE[key] = gateway
    return gateway, config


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


def process_interpretation_job(
    session: Session,
    *,
    job_id: int,
    worker_identity: str,
    settings: Settings,
) -> FloorPlanInterpretationRun | None:
    page_outcome = None
    try:
        claim = claim_processing_job(
            session,
            job_id=job_id,
            worker_identity=worker_identity,
            lease_seconds=LEASE_SECONDS,
        )
    except ProcessingExecutionError as error:
        raise InterpretationProcessingError(error.code) from None
    try:
        job = lock_processing_job(session, job_id=job_id)
        if job is None or job.job_type != "floor_plan_analysis":
            raise InterpretationProcessingError("PROCESSING_CONTEXT_NOT_FOUND")
        attempt = lock_attempt(session, attempt_id=claim.attempt_id)
        if (job.status != "processing" or attempt is None or attempt.status != "active"
                or attempt.active_marker is not True or attempt.worker_identity != worker_identity
                or attempt.lease_expires_at <= datetime.now(UTC).replace(tzinfo=None)
                or find_cancellation(session, job_id=job_id) is not None):
            raise InterpretationProcessingError("PROCESSING_ATTEMPT_NOT_ACTIVE")
        outcomes = list_page_outcomes(session, processing_job_id=job.id)
        if not outcomes:
            pages = list_pages_for_floor_plan(session, floor_plan_id=job.floor_plan_id)
            if len(pages) != 1:
                raise InterpretationProcessingError("PROCESSING_PAGE_SELECTION_REQUIRED")
            try:
                outcomes = configure_page_outcomes(
                    session, processing_job=job, page_numbers=[pages[0].page_number]
                )
            except PageSelectionError as error:
                raise InterpretationProcessingError(error.code) from None
        try:
            pinned_configuration = pin_job_configuration(
                session, processing_job=job, settings=settings
            )
        except InterpretationConfigurationError as error:
            raise InterpretationProcessingError(error.code) from None
        requeue_retryable_pages(session, processing_job_id=job.id)
        # The shared session disables autoflush. Persist recovered page states
        # before the next-page SQL query, while retaining the claimed lease.
        session.flush()
        page_outcome = next_selected_page(session, processing_job_id=job.id)
        if page_outcome is None:
            raise InterpretationProcessingError("PROCESSING_PAGE_SELECTION_REQUIRED")
        page_outcome.status = "processing"
        page_outcome.progress = 1
        session.commit()
        job, floor_plan, source_manifest, page = _context(
            session, job_id, page_outcome.page_number
        )
        drawing_selection = load_drawing_selection(session, processing_job_id=job.id)
        region = None
        selection_parameters = ()
        if drawing_selection is not None:
            if pinned_configuration.provider not in (PROVIDER, multiclass.PROVIDER):
                raise InterpretationProcessingError("DRAWING_SELECTION_PROVIDER_CONFLICT")
            trusted_selection_source(session, selection=drawing_selection,
                job=job, page=page, settings=settings)
            region = selection_region(drawing_selection)
            selection_parameters = (
                InferenceParameter(name="drawing-region", value=region.model_dump_json()),
                InferenceParameter(name="drawing-selection-sha256", value=drawing_selection.selection_sha256),
                InferenceParameter(name="source-selection-run-id", value=str(drawing_selection.source_run_id)),
            )
        existing = find_by_processing_job(session, processing_job_id=job_id,
                                          floor_plan_page_id=page.id)
        if existing is not None:
            expected_provider = pinned_configuration.provider
            return _persist_fenced_run(
                session, claim=claim, worker_identity=worker_identity, run=existing,
                page_outcome=page_outcome, provider=expected_provider,
            )
        _heartbeat(
            session,
            attempt_id=claim.attempt_id,
            worker_identity=worker_identity,
            stage="source_preparation",
        )
        artifact = _registered_artifact(
            session,
            job=job,
            floor_plan=floor_plan,
            source_manifest=source_manifest,
            settings=settings,
            page=page,
            drawing_selection=drawing_selection,
        )
        if drawing_selection is not None and artifact.record.sha256 != drawing_selection.source_artifact_sha256:
            raise InterpretationProcessingError("DRAWING_SELECTION_SOURCE_CONFLICT")
        _heartbeat(
            session,
            attempt_id=claim.attempt_id,
            worker_identity=worker_identity,
            stage="normalization",
        )
        rgb = _decode_rgb(artifact.content)
        _heartbeat(
            session,
            attempt_id=claim.attempt_id,
            worker_identity=worker_identity,
            stage="geometry_evidence",
        )
        _heartbeat(
            session,
            attempt_id=claim.attempt_id,
            worker_identity=worker_identity,
            stage="symbol_evidence",
        )
        run_id = uuid4().hex
        experimental = pinned_configuration.provider == EXPERIMENTAL_PROVIDER
        linked = pinned_configuration.provider == LINKED_PROVIDER
        general = pinned_configuration.provider == multiclass.PROVIDER
        trained = pinned_configuration.provider in (TRAINED_PROVIDER, LINKED_PROVIDER, multiclass.PROVIDER)
        trained_checkpoint = multiclass.CHECKPOINT_SHA256 if general else LINKED_CHECKPOINT_SHA256 if linked else TRAINED_CHECKPOINT_SHA256
        trained_dataset = multiclass.TRAINING_DATASET_SHA256 if general else LINKED_DATASET_SHA256 if linked else TRAINED_DATASET_SHA256
        gateway_configured = None if experimental or trained else _configured_local_gateway(settings)
        if pinned_configuration.provider == PROVIDER:
            # Tests and unconfigured jobs may explicitly pin the deterministic
            # demo provider; keep that choice stable even if settings change.
            gateway_configured = None
        if gateway_configured is None:
            if pinned_configuration.provider in (LOCAL_PROVIDER, MANUAL_REVIEW_PROVIDER):
                # A promoted release never silently falls back to the demo CV
                # detector when its local gateway is unavailable or fenced.
                raise InterpretationProcessingError("MODEL_UNAVAILABLE")
            provider = pinned_configuration.provider
            pdf_parameters=()
            views=()
            pdf_warning=None
            pdf_index=None
            if getattr(floor_plan,'mime_type',None)=='application/pdf' and provider in (PROVIDER,multiclass.PROVIDER):
                # Preserve source primitives before running raster interpretation.
                # Explicit human scopes take priority over automatic view proposals.
                try:
                    evidence,views,pdf_parameters=prepare_pdf_source_evidence(floor_plan=floor_plan,
                        source_manifest=source_manifest,page=page,artifact=artifact,settings=settings)
                    pdf_index=PrimitiveIndex(evidence)
                    pdf_parameters+=(InferenceParameter(name='pdf-wall-evidence-version',value=PDF_WALL_VERSION),)
                    pdf_parameters+=(InferenceParameter(name='pdf-wall-recognition-version',value=PDF_WALL_RECOGNITION_VERSION),
                                     InferenceParameter(name='pdf-wiring-recognition-version',value=PDF_WIRING_RECOGNITION_VERSION))
                except PdfEvidenceError as error:
                    if str(error)=='ORIGINAL_INTEGRITY_FAILED':
                        raise InterpretationProcessingError('ORIGINAL_INTEGRITY_FAILED') from None
                    pdf_warning=CandidateWarning(code='pdf_evidence_unavailable',severity='warning',
                        message='PDF vector evidence was unavailable or exceeded its bounded budget. '
                                'Raster proposals remain reviewable; separate views and line semantics are unresolved.')
                    pdf_parameters=(InferenceParameter(name='pdf-source-capability',value='unavailable'),)
                if region is not None:views=()
            scopes=[v['region'] for v in views] if views else [region]
            payloads=[]
            for scope in scopes:
                if views:
                    # Stages describe the coordinated job, not each crop. The
                    # worker already reached symbol_evidence; repeating an older
                    # geometry stage would violate the PRE9 monotonic fence.
                    _heartbeat(session,attempt_id=claim.attempt_id,worker_identity=worker_identity,
                               stage='symbol_evidence')
                payloads.append(_interpret_cv_scope(rgb,region=scope,experimental=experimental,
                    trained=trained,general=general,linked=linked,pdf_index=pdf_index))
            payload=merge_view_payloads(payloads) if views else payloads[0]
            if views:
                plan_regions=[r for r in payload.regions if r.kind=='plan_region']
                summaries=[];outcomes=[]
                for view,scope_result,plan_region in zip(views,payloads,plan_regions):
                    summaries.append(dict(label=view['label'],region=view['region'].model_dump(),
                        state=view['state'],region_id=plan_region.id))
                    outcomes.append(dict(region_id=plan_region.id,walls=scope_result.walls.state,
                        symbols=scope_result.symbols.state,wiring=scope_result.observed_routes.state))
                    # Geometry runs on the native crop; wiring/chromatic stages
                    # use the scoped full-page plane. Record BOTH configurations.
                    pdf_parameters+=(InferenceParameter(name=f'preprocessing-view-{plan_region.id}',
                        value=json.dumps(preprocessing_configuration(view['region'].width,view['region'].height),
                                         sort_keys=True,separators=(',',':'))),)
                pdf_parameters=tuple(p for p in pdf_parameters if p.name!='source-view-regions')+(
                    InferenceParameter(name='source-view-regions',value=json.dumps(summaries,separators=(',',':'))),
                    InferenceParameter(name='source-view-outcomes',value=json.dumps(outcomes,separators=(',',':'))))
            if getattr(floor_plan,'mime_type',None)=='application/pdf':
                warning=pdf_warning or CandidateWarning(code='drawing_legend_required',severity='warning',
                    message='PDF line styles are preserved, not electrical meanings. Review this drawing\'s '
                            'legend before assigning installation types; floor/view heights are not inferred.')
                payload=type(payload).model_validate(payload.model_copy(update={
                    'document_state':'partial','warnings':payload.warnings+(warning,)}).model_dump())
            payload,recovery_parameters = recover_worker_wiring(payload,rgb,
                root=get_processed_directory(settings),job_id=job.id,page_id=page.id,
                source_sha256=artifact.record.sha256,settings=settings,
                heartbeat=lambda:_heartbeat(session,attempt_id=claim.attempt_id,
                    worker_identity=worker_identity,stage='symbol_evidence'))
            candidate = build_candidate_envelope(
                payload,
                CandidateHostProvenance(
                    candidate_run_id=run_id,
                    processing_job_id=job.id,
                    floor_plan_source_id=source_manifest.id,
                    floor_plan_page_id=page.id,
                    source_artifact_id=artifact.record.id,
                    source_page_number=page.page_number,
                    source_sha256=source_manifest.original_sha256,
                    source_artifact_sha256=artifact.record.sha256,
                    expected_width_pixels=artifact.record.pixel_width,
                    expected_height_pixels=artifact.record.pixel_height,
                    model_release_id=provider,
                    base_model_revision=(f"yolo11n-warmstart-{multiclass.TRAINING_BASE_SHA256[:12]}" if general else
                                         f"yolo11n-{TRAINED_BASE_SHA256[:12]}" if trained else
                                         f"opencv-template-{cv2.__version__}" if experimental else
                                         f"opencv-{cv2.__version__}"),
                    adapter_revision=f"supervised-{trained_checkpoint[:12]}" if trained else None,
                    prompt_version=(multiclass.PROMPT_VERSION if general else
                                    "partial-label-symbol-detector-v1" if trained else
                                    "pull-template-v1" if experimental else "demo-cv-room-v2"),
                    runtime_version=("ultralytics-local-cpu-v1" if trained else f"opencv-{cv2.__version__}"),
                    inference_parameters=tuple(sorted(selection_parameters + pdf_parameters + recovery_parameters + (
                        InferenceParameter(name="preprocessing-configuration", value=json.dumps(
                            preprocessing_configuration(
                                region.width if region else rgb.shape[1],
                                region.height if region else rgb.shape[0]), sort_keys=True, separators=(',', ':'))),
                        *((InferenceParameter(name="symbol-configuration-sha256", value=multiclass.configuration_sha256()),)
                          if general else ()),
                        InferenceParameter(name="geometry-evidence-version", value=CV_EVIDENCE_VERSION),
                        InferenceParameter(name="chromatic-wall-evidence-version", value=CHROMATIC_CONFIGURATION['version']),
                        InferenceParameter(name="wiring-evidence-version", value=WIRING_EVIDENCE_VERSION),
                    ) + (
                        (
                            InferenceParameter(name="checkpoint-sha256", value=trained_checkpoint),
                            InferenceParameter(name="dataset-sha256", value=trained_dataset),
                            InferenceParameter(name="detector-score-threshold", value=str(multiclass.THRESHOLD if general else TRAINED_THRESHOLD)),
                            *((InferenceParameter(name="development-profile", value=multiclass.PROFILE),
                               InferenceParameter(name="model-class-count", value=str(multiclass.CLASS_COUNT))) if general else ()),
                            InferenceParameter(name="partial-label-training", value="true"),
                            InferenceParameter(name="provider", value=provider),
                            *((InferenceParameter(name="refinement-manifest-sha256", value=multiclass.REFINEMENT_MANIFEST_SHA256),)
                              if general and multiclass.REFINEMENT_MANIFEST_SHA256 else ()),
                            InferenceParameter(name="review-required", value="true"),
                            *((InferenceParameter(name="serving-dataset-sha256", value=multiclass.DATASET_SHA256),)
                              if general and multiclass.PROFILE == 'power80' else ()),
                        ) if trained else (
                            InferenceParameter(name="provider", value=provider),
                            InferenceParameter(name="review-required", value="true"),
                            *((
                                InferenceParameter(name="template-class", value="sheet-20:L05 Pull station"),
                                InferenceParameter(name="template-score-threshold", value=str(EXPERIMENTAL_THRESHOLD)),
                            ) if experimental else ()),
                        )
                    ), key=lambda parameter: parameter.name)),
                    created_at=datetime.now(UTC),
                ),
            )
        else:
            if pinned_configuration.provider == MANUAL_REVIEW_PROVIDER:
                raise InterpretationProcessingError("MODEL_UNAVAILABLE")
            gateway, gateway_config = gateway_configured
            provider = LOCAL_PROVIDER
            prepared_context = prepare_page_context(
                rgb, page_number=page.page_number
            )
            provenance = CandidateHostProvenance(
                candidate_run_id=run_id,
                processing_job_id=job.id,
                floor_plan_source_id=source_manifest.id,
                floor_plan_page_id=page.id,
                source_artifact_id=artifact.record.id,
                source_page_number=page.page_number,
                source_sha256=source_manifest.original_sha256,
                source_artifact_sha256=artifact.record.sha256,
                expected_width_pixels=artifact.record.pixel_width,
                expected_height_pixels=artifact.record.pixel_height,
                model_release_id=getattr(
                    pinned_configuration,
                    "model_release_id",
                    _safe_release(gateway_config.model_name, LOCAL_PROVIDER),
                ),
                base_model_revision=_safe_release(
                    gateway_config.model_revision, "unavailable"
                ),
                adapter_revision=(
                    _safe_release(str(gateway_config.adapter_path), "none")
                    if gateway_config.adapter_path
                    else None
                ),
                prompt_version=gateway_config.system_prompt_version,
                runtime_version="u8-loopback-http-v1",
                inference_parameters=(
                    InferenceParameter(name="provider", value=provider),
                    InferenceParameter(name="review-required", value="true"),
                ),
                created_at=datetime.now(UTC),
            )
            request = GatewayInferenceRequest(
                run_id=run_id,
                page_number=page.page_number,
                prompt=(
                    "Interpret this electrical floor-plan page. Return only the "
                    "strict U2 candidate payload; preserve unknowns and review "
                    "state rather than inventing geometry or classes."
                ),
                provenance=provenance,
                decoding_temperature=gateway_config.temperature,
                max_tokens=gateway_config.max_output_tokens,
            )
            try:
                result = gateway.submit_inference(request, prepared_context)
            except GatewayTimeoutError:
                raise InterpretationProcessingError("MODEL_TIMEOUT") from None
            except GatewayError as error:
                raise InterpretationProcessingError(error.code) from None
            candidate = result.candidate
            recovered,recovery_parameters=recover_worker_wiring(candidate.payload,rgb,
                root=get_processed_directory(settings),job_id=job.id,page_id=page.id,
                source_sha256=artifact.record.sha256,settings=settings,
                heartbeat=lambda:_heartbeat(session,attempt_id=claim.attempt_id,
                    worker_identity=worker_identity,stage='symbol_evidence'))
            parameters={p.name:p for p in candidate.provenance.inference_parameters}
            parameters.update({p.name:p for p in recovery_parameters})
            parameters['wiring-evidence-version']=InferenceParameter(name='wiring-evidence-version',value=WIRING_EVIDENCE_VERSION)
            candidate=type(candidate).model_validate(candidate.model_copy(update={'payload':recovered,
                'provenance':candidate.provenance.model_copy(update={'inference_parameters':tuple(parameters[key] for key in sorted(parameters))})}).model_dump())
        serialized = candidate.model_dump_json()
        run = FloorPlanInterpretationRun(
            candidate_run_id=run_id,
            processing_job_id=job.id,
            floor_plan_id=floor_plan.id,
            floor_plan_page_id=page.id,
            source_artifact_id=artifact.record.id,
            provider=provider,
            candidate_sha256=sha256(serialized.encode("utf-8")).hexdigest(),
            candidate_json=serialized,
        )
        _heartbeat(
            session,
            attempt_id=claim.attempt_id,
            worker_identity=worker_identity,
            stage="persistence",
        )
        return _persist_fenced_run(
            session, claim=claim, worker_identity=worker_identity, run=run,
            page_outcome=page_outcome, provider=provider,
        )
    except (InterpretationProcessingError, DrawingSelectionError) as error:
        session.rollback()
        _finish_fenced_failure(session, claim=claim, worker_identity=worker_identity,
            page_outcome=page_outcome, failure_code=error.code)
        raise InterpretationProcessingError(error.code) from None
    except Exception as error:
        session.rollback()
        frame = error.__traceback__
        while frame is not None and frame.tb_next is not None:
            frame = frame.tb_next
        # Diagnostics identify code and job, never exception payloads, source
        # pixels, credentials or private absolute paths.
        logger.error('Interpretation failure job_id=%s attempt_id=%s error_type=%s source=%s line=%s',
            job_id, claim.attempt_id, type(error).__name__,
            Path(frame.tb_frame.f_code.co_filename).name if frame else 'unknown',
            frame.tb_lineno if frame else 0)
        if isinstance(error, ValidationError):
            # Log rule codes and schema locations, never rejected input values,
            # exception contexts, source pixels or private paths.
            details = [{'rule': item['type'], 'location': [
                part if isinstance(part, int) else part if re.fullmatch(r'[a-z][a-z0-9_]{0,63}', str(part)) else '<field>'
                for part in item['loc'][:8]]}
                for item in error.errors(include_input=False, include_url=False, include_context=False)[:8]]
            logger.error('Interpretation validation job_id=%s rules=%s', job_id, details)
        code = ('PROCESSING_RESOURCE_LIMIT' if isinstance(error, MemoryError) else
                'INTERPRETATION_OUTPUT_INVALID' if isinstance(error, ValidationError) else
                'INTERPRETATION_PROCESSING_FAILED')
        _finish_fenced_failure(session, claim=claim, worker_identity=worker_identity,
            page_outcome=page_outcome, failure_code=code)
        raise InterpretationProcessingError(code) from None
