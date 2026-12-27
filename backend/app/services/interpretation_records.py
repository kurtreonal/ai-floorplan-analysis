"""Reads a plan's interpretation, its reviews and its drawing context, for people who may see it."""
from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.ai.floor_plan_interpretation.candidate import FloorPlanInterpretationCandidate
from app.models import (
    FloorPlan, FloorPlanInterpretationReview, FloorPlanInterpretationRun, Project, ProjectFloor, User,
)
from app.repositories.floor_plan_interpretation_repository import find_latest_review, find_latest_previous_review
from app.services.wiring_legend_service import annotate_wiring
from app.routing.endpoint_connections import connect_touching_endpoints
from app.repositories.analysis_settings_repository import latest_elevation, latest_scales


SAFE_ERROR_MESSAGE = "The plan interpretation operation could not be completed."


class PlanInterpretationError(RuntimeError):
    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(SAFE_ERROR_MESSAGE)


@dataclass(frozen=True)
class PlanInterpretationRecord:
    run: FloorPlanInterpretationRun
    candidate: FloorPlanInterpretationCandidate
    review: FloorPlanInterpretationReview | None
    review_document: dict[str, object] | None
    generated_wiring: list[dict] | None = None
    draft_wiring_limitations: list[str] | None = None
    observed_wiring: list[dict] | None = None
    draft_walls: list[dict] | None = None
    draft_review: dict | None = None
    routing_context: dict | None = None


def _routing_context(session, run):
    from app.services.application_defaults_service import mounting_defaults, opening_defaults
    floor = session.get(FloorPlan, run.floor_plan_id).project_floor_id
    elevation = latest_elevation(session, floor)
    scale = latest_scales(session,[run.floor_plan_page_id]).get(run.floor_plan_page_id)
    candidate = _candidate(run)
    plane = candidate.payload.source_plane
    from app.services.draft_scale_service import source_scale
    metric = source_scale(session, run, plane, scale,
        multiple_views=any(w.code=='separate_source_views' for w in candidate.payload.warnings))
    return {'floor_elevation_meters': float(elevation.elevation_meters)
            if elevation and elevation.elevation_meters is not None else None,
            **metric,'opening_defaults':opening_defaults(session),
            'mounting_defaults':{**mounting_defaults(session),**metric.get('mounting_defaults',{})}}


def _fail(code: str) -> None:
    raise PlanInterpretationError(code)


def _candidate(run: FloorPlanInterpretationRun) -> FloorPlanInterpretationCandidate:
    if sha256(run.candidate_json.encode("utf-8")).hexdigest() != run.candidate_sha256:
        _fail("INTERPRETATION_INTEGRITY_FAILED")
    try:
        candidate = FloorPlanInterpretationCandidate.model_validate_json(
            run.candidate_json
        )
    except Exception:
        _fail("INTERPRETATION_INTEGRITY_FAILED")
    if candidate.provenance.candidate_run_id != run.candidate_run_id:
        _fail("INTERPRETATION_INTEGRITY_FAILED")
    return candidate


def _review_document(review: FloorPlanInterpretationReview) -> dict[str, object]:
    if sha256(review.review_json.encode("utf-8")).hexdigest() != review.review_sha256:
        _fail("REVIEW_INTEGRITY_FAILED")
    try:
        value = json.loads(review.review_json)
    except (TypeError, ValueError):
        _fail("REVIEW_INTEGRITY_FAILED")
    if type(value) is not dict:
        _fail("REVIEW_INTEGRITY_FAILED")
    return value


def _authorized_run(
    session: Session,
    *,
    current_user: User,
    floor_plan_id: int,
    write: bool,
    processing_job_id: int | None = None,
) -> FloorPlanInterpretationRun:
    role = getattr(getattr(current_user, "role", None), "name", None)
    if role not in ({"DESIGNER"} if write else {"ADMIN", "DESIGNER"}):
        _fail("AUTHORIZATION_DENIED")
    if write:
        from app.repositories.floor_plan_lifecycle_repository import lock_active_plan
        if lock_active_plan(session, floor_plan_id) is None:
            _fail("INTERPRETATION_NOT_FOUND")
    statement = (
        select(FloorPlanInterpretationRun)
        .join(FloorPlan, FloorPlanInterpretationRun.floor_plan_id == FloorPlan.id)
        .join(ProjectFloor, FloorPlan.project_floor_id == ProjectFloor.id)
        .join(Project, ProjectFloor.project_id == Project.id)
        .where(FloorPlan.id == floor_plan_id)
    )
    if role == "DESIGNER":
        statement = statement.where(Project.owner_id == current_user.id)
    if processing_job_id is not None:
        statement = statement.where(FloorPlanInterpretationRun.processing_job_id == processing_job_id)
    run = session.scalar(
        statement.order_by(FloorPlanInterpretationRun.processing_job_id.desc(), FloorPlanInterpretationRun.id.desc()).limit(1)
    )
    if run is None:
        _fail("INTERPRETATION_NOT_FOUND")
    return run


def retrieve_interpretation(
    session: Session,
    *,
    current_user: User,
    floor_plan_id: int,
    processing_job_id: int | None = None,
) -> PlanInterpretationRecord:
    try:
        run = _authorized_run(
            session,
            current_user=current_user,
            floor_plan_id=floor_plan_id,
            write=False,
            processing_job_id=processing_job_id,
        )
        review = find_latest_review(session, interpretation_run_id=run.id)
        candidate = _candidate(run)
        document = None if review is None else _review_document(review)
        inherited = {}
        if review is None:
            previous = find_latest_previous_review(session, run=run)
            if previous is not None:
                from app.ai.floor_plan_interpretation.reviewed_reference import inherit_review_draft
                inherited = inherit_review_draft(candidate, _candidate(previous[0]),
                                                      _review_document(previous[1]))
                document = inherited or None
        drawing_name=session.get(FloorPlan,run.floor_plan_id).original_filename
        document = annotate_wiring(session,candidate,document,drawing_name=drawing_name)
        from app.routing.draft_wiring import generate_draft_wiring
        document = connect_touching_endpoints(candidate, document)
        generated, limitations = generate_draft_wiring(candidate, document)
        document=annotate_wiring(session,candidate,{**document,'generated_wiring':generated},
                                 drawing_name=drawing_name)
        document = connect_touching_endpoints(candidate, document)
        generated=document['generated_wiring']
        if current_user.role.name != "DESIGNER":  # Suggestions without an answer are the designer's own.
            for saved in (document, inherited):
                saved.pop("proposed_symbols", None)
        return PlanInterpretationRecord(
            run=run,
            candidate=candidate,
            review=review,
            review_document=document,
            generated_wiring=generated,
            draft_wiring_limitations=limitations,
            observed_wiring=document.get("observed_wiring",[]),
            draft_walls=inherited.get('walls'),
            draft_review=inherited or None,
            routing_context=_routing_context(session, run),
        )
    except PlanInterpretationError:
        raise
    except SQLAlchemyError:
        session.rollback()
        _fail("INTERPRETATION_RETRIEVAL_FAILED")
