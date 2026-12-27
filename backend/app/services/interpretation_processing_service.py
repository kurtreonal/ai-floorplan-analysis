"""Runs one plan-reading job from the stored upload to a saved candidate."""
from __future__ import annotations

from datetime import UTC, datetime
from hashlib import sha256
import json
import logging
from pathlib import Path
import re
from uuid import uuid4
from pydantic import ValidationError
import cv2
from sqlalchemy.orm import Session

from app.ai.floor_plan_interpretation.candidate import (
    CandidateHostProvenance, CandidateWarning, InferenceParameter, build_candidate_envelope,
)
from app.ai.floor_plan_interpretation.baseline_cv import (
    EVIDENCE_VERSION as CV_EVIDENCE_VERSION, preprocessing_configuration,
)
from app.ai.floor_plan_interpretation.chromatic_walls import CONFIGURATION as CHROMATIC_CONFIGURATION
from app.ai.floor_plan_interpretation.automatic_wiring import EVIDENCE_VERSION as WIRING_EVIDENCE_VERSION
from app.ai.floor_plan_interpretation import multiclass_symbol_detector as multiclass
from app.ai.floor_plan_interpretation.experimental_pull_station import (
    PROVIDER as EXPERIMENTAL_PROVIDER, THRESHOLD as EXPERIMENTAL_THRESHOLD,
)
from app.ai.floor_plan_interpretation.experimental_symbol_detector import (
    BASE_SHA256 as TRAINED_BASE_SHA256, CHECKPOINT_SHA256 as TRAINED_CHECKPOINT_SHA256,
    DATASET_SHA256 as TRAINED_DATASET_SHA256, LINKED_CHECKPOINT_SHA256, LINKED_DATASET_SHA256, LINKED_PROVIDER,
    PROVIDER as TRAINED_PROVIDER, THRESHOLD as TRAINED_THRESHOLD,
)
from app.core.config import Settings, get_processed_directory
from app.models import FloorPlanInterpretationRun
from app.repositories.floor_plan_interpretation_repository import find_by_processing_job
from app.repositories.processing_execution_repository import find_cancellation, lock_attempt, lock_processing_job
from app.services.processing_execution_service import ProcessingExecutionError, claim_processing_job
from app.services.interpretation_page_outcome_service import (
    PageSelectionError, configure_page_outcomes, next_selected_page, list_page_outcomes, list_pages_for_floor_plan,
    requeue_retryable_pages,
)
from app.services.interpretation_job_configuration_service import (
    InterpretationConfigurationError, pin_job_configuration,
)
from app.services.drawing_selection_service import (
    DrawingSelectionError, load_drawing_selection, selection_region, trusted_selection_source,
)
from app.services.pdf_source_evidence_service import prepare_pdf_source_evidence
from app.ai.floor_plan_interpretation.pdf_evidence import PdfEvidenceError, PrimitiveIndex
from app.ai.floor_plan_interpretation.pdf_wall_evidence import VERSION as PDF_WALL_VERSION
from app.ai.floor_plan_interpretation.pdf_wall_recognition import VERSION as PDF_WALL_RECOGNITION_VERSION
from app.ai.floor_plan_interpretation.pdf_observed_wiring import VERSION as PDF_WIRING_RECOGNITION_VERSION
from app.ai.floor_plan_interpretation.scoped_analysis import merge_view_payloads
from app.ai.floor_plan_interpretation.openings import with_openings, VERSION as OPENING_VERSION
from app.services.wiring_recovery_service import recover_worker_wiring
from app.services.interpretation_job_storage import (
    PROVIDER, LEASE_SECONDS, InterpretationProcessingError, _context, _heartbeat, _registered_artifact,
    _persist_fenced_run, _finish_fenced_failure,
)
from app.services.interpretation_page_reading import _interpret_cv_scope, _decode_rgb


logger = logging.getLogger(__name__)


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
        if pinned_configuration.provider in ("local_vlm_gateway", "manual_review"):
            # The local VLM gateway was retired on 16 December 2026; a job pinned
            # to it (none exist) never silently falls back to another detector.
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
        recovery_parameters=()
        try:
            payload,recovery_parameters = recover_worker_wiring(payload,rgb,
                root=get_processed_directory(settings),job_id=job.id,page_id=page.id,
                source_sha256=artifact.record.sha256,settings=settings,
                heartbeat=lambda:_heartbeat(session,attempt_id=claim.attempt_id,
                    worker_identity=worker_identity,stage='symbol_evidence'))
        except (ValueError,cv2.error) as error:
            # Extra wires only: the devices, walls and wires already found are kept.
            logger.warning('Extra wires were skipped for one page: %s',type(error).__name__)
        # Last, so walls, devices and wires can never depend on it.
        _heartbeat(session,attempt_id=claim.attempt_id,worker_identity=worker_identity,stage='symbol_evidence')
        # They are extra suggestions, so no error in finding them may cost the scan.
        try:payload=with_openings(payload,rgb)
        except Exception as error:logger.warning('Doors and windows were skipped for one page: %s',type(error).__name__)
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
                    InferenceParameter(name="opening-evidence-version", value=OPENING_VERSION),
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
