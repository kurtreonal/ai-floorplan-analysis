from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.plan_interpretation import (
    FloorHeightRequest,
    HomerunRouteRequest,
    HomerunRouteResponse,
    OtherFloorsResponse,
    PlacementHintRequest,
    PlacementProposalRequest,
    PlacementProposalResponse,
    PlacementRuleReference,
    PlanInterpretationResponse,
    PlanLayoutSaveRequest,
    PlanReviewRequest,
    PlanReviewResponse,
    WorkingCopyRequest,
    WorkingCopyResponse,
    WorkingCopySaved,
)
from app.schemas.layout import LayoutResponse
from app.services import homerun_route_service, other_floor_wiring, placement_proposals, review_working_copy_service
from app.services.interpretation_records import (
    PlanInterpretationError, PlanInterpretationRecord, retrieve_interpretation,
)
from app.services.interpretation_review_service import append_interpretation_review
from app.services.approved_layout_service import save_approved_interpretation_layout


router = APIRouter(tags=["floor-plan interpretation"])

GENERIC_MESSAGE = 'VED could not complete this plan request. Please try again.'
# What the Designer must fix for each known error (panel audit A-04). Keyed by the
# service's code, so internal codes such as REVIEW_SAVE_FAILED keep a message too.
MESSAGES = {
    'SOURCE_VIEW_ASSIGNMENT_REQUIRED': 'Assign one drawing view to this floor before measured canonical publication. '
                                       'The multi-view 2D draft can still be saved.',
    'INVALID_WIRING_JUNCTION': 'Connected wires have conflicting placement, height or circuit settings. Review the junction and save again.',
    'INVALID_DEVICE_ATTACHMENT': 'A wiring connection no longer matches its device. Reconnect that endpoint and save again.',
    'REVIEW_COORDINATE_OUT_OF_BOUNDS': 'A drawing point is outside the uploaded page. Move it inside the page and save again.',
    'UNKNOWN_CANDIDATE_IDENTITY': 'This draft refers to an item from another analysis. Open the current plan before saving.',
    'REVIEW_SAVE_FAILED': 'The draft could not be saved. Keep this page open and try again.',
    'AUTHORIZATION_DENIED': 'Your account cannot change this plan.',
    'INTERPRETATION_NOT_FOUND': 'This plan analysis is unavailable. Open the plan again from the project.',
    'REVIEW_NOT_FOUND': 'That saved draft is unavailable. Open the plan again from the project.',
    'STALE_INTERPRETATION_RUN': 'This analysis has been superseded. Open the latest result from the project to edit and save.',
    'STALE_REVIEW_REVISION': 'A newer saved draft exists. Reload the plan before saving.',
    'STALE_LAYOUT_VERSION': 'A newer saved layout exists. Reload the plan before saving.',
    'IDEMPOTENCY_KEY_CONFLICT': 'This save was already used for different content. Reload the plan and save again.',
    'DUPLICATE_WALL_IDENTITY': 'Two walls in this draft share an id. Reload the plan and save again.',
    'DUPLICATE_ROOM_IDENTITY': 'Two rooms in this draft share an id. Reload the plan and save again.',
    'DUPLICATE_SYMBOL_IDENTITY': 'Two devices in this draft share an id. Reload the plan and save again.',
    'DUPLICATE_OPENING_IDENTITY': 'Two doors or windows in this draft share an id. Reload the plan and save again.',
    'DUPLICATE_FURNITURE_IDENTITY': 'Two pieces of furniture in this draft share an id. Reload the plan and save again.',
    'OPENING_HEIGHTS_INVALID': 'The top of a door or window is not above its bottom. Correct its heights and save again.',
    'REVIEW_INCOMPLETE': 'Some detected items have no decision yet. Accept, correct or reject every detected wall, room, device and wire before completing the review.',
    'REVIEW_HAS_UNRESOLVED_TARGETS': 'Some items are still marked unresolved. Accept, correct or reject them before completing the review.',
    'CHECKLIST_PENDING': 'Finish the review checklist before completing the review.',
    'SYMBOL_MAPPING_REQUIRED': 'Give every accepted device an approved VED symbol before completing the review.',
    'PROVISIONAL_SWITCH_COUNT_REQUIRES_CORRECTION': 'Confirm or correct the proposed switch gang count before completing the review. You can still save an unfinished draft.',
    'APPROVED_GEOMETRY_EMPTY': 'Nothing is accepted yet. Accept at least one wall or device before approving the plan for layout.',
    'LAYOUT_REVIEW_NOT_APPROVED': 'Complete the review and approve it for layout before saving the layout.',
    'METRIC_INPUTS_UNRESOLVED': 'Set the page scale and floor elevation for this plan before saving the layout.',
    'SCALE_REFERENCE_MISMATCH': 'The saved scale does not match this page. Measure the scale again.',
    'OBSERVED_WIRING_INCOMPLETE': 'A traced wire is marked partial. Finish tracing it, or reject it, before approving the plan for layout.',
    'OBSERVED_WIRING_ELEVATION_REQUIRED': 'A wire has no height. Set its height above the floor and save again.',
    'DEVICE_MOUNTING_HEIGHT_REQUIRED': "A device connected to a wire has no mounting height. Set the device's mounting height and save again.",
    'NO_PLACEMENT_RULES': 'VED has no placement rules yet, so there is nothing to suggest. An Admin adds them under Settings.',
    'PLACEMENT_NEEDS_ROOMS': 'Draw the walls and the rooms first. The suggestions follow them.',
    'UNKNOWN_PLACEMENT_RULE': 'A suggested device names a rule VED does not have. Remove the suggestions, then ask for them again.',
    'WORKING_COPY_ELSEWHERE': 'This plan was changed in another window. Reload the page to see those changes.',
    'WORKING_COPY_TOO_LARGE': 'These changes are too large to keep. Save the plan.',
    'DEVICE_NOT_ON_MOUNTING_WALL': 'A wall-mounted device is not on its wall. Move it onto the wall or choose another wall, then save again.',
}


def _error(error: PlanInterpretationError) -> HTTPException:
    status_code = {
        "AUTHORIZATION_DENIED": status.HTTP_403_FORBIDDEN,
        "DATASET_APPROVER_AUTHORITY_INVALID": status.HTTP_403_FORBIDDEN,
        "DATASET_APPROVER_SELF_APPROVAL_DENIED": status.HTTP_403_FORBIDDEN,
        "INTERPRETATION_NOT_FOUND": status.HTTP_404_NOT_FOUND,
        "REVIEW_NOT_FOUND": status.HTTP_404_NOT_FOUND,
        "STALE_INTERPRETATION_RUN": status.HTTP_409_CONFLICT,
        "STALE_REVIEW_REVISION": status.HTTP_409_CONFLICT,
        "NO_PLACEMENT_RULES": status.HTTP_409_CONFLICT,
        "WORKING_COPY_ELSEWHERE": status.HTTP_409_CONFLICT,
        "WORKING_COPY_TOO_LARGE": status.HTTP_413_CONTENT_TOO_LARGE,
        "REVIEW_HAS_UNRESOLVED_TARGETS": status.HTTP_409_CONFLICT,
        "CHECKLIST_PENDING": status.HTTP_409_CONFLICT,
        "METRIC_INPUTS_UNRESOLVED": status.HTTP_409_CONFLICT,
        "SCALE_REFERENCE_MISMATCH": status.HTTP_409_CONFLICT,
        "SYMBOL_MAPPING_REQUIRED": status.HTTP_409_CONFLICT,
        "PROVISIONAL_SWITCH_COUNT_REQUIRES_CORRECTION": status.HTTP_409_CONFLICT,
        "LAYOUT_REVIEW_NOT_APPROVED": status.HTTP_409_CONFLICT,
        "OBSERVED_WIRING_INCOMPLETE": status.HTTP_409_CONFLICT,
        "OBSERVED_WIRING_ELEVATION_REQUIRED": status.HTTP_409_CONFLICT,
        "SOURCE_VIEW_ASSIGNMENT_REQUIRED": status.HTTP_409_CONFLICT,
    }.get(error.code, status.HTTP_422_UNPROCESSABLE_CONTENT)
    public_codes = {
        "INVALID_DEVICE_ATTACHMENT", "INVALID_WIRING_JUNCTION", "DEVICE_MOUNTING_HEIGHT_REQUIRED", "DEVICE_NOT_ON_MOUNTING_WALL",
        "SOURCE_VIEW_ASSIGNMENT_REQUIRED",
        "NO_PLACEMENT_RULES", "PLACEMENT_NEEDS_ROOMS", "UNKNOWN_PLACEMENT_RULE",
        "AUTHORIZATION_DENIED",
        "DATASET_APPROVER_AUTHORITY_INVALID",
        "DATASET_APPROVER_SELF_APPROVAL_DENIED",
        "INTERPRETATION_NOT_FOUND",
        "REVIEW_NOT_FOUND",
        "STALE_INTERPRETATION_RUN",
        "STALE_REVIEW_REVISION",
        "WORKING_COPY_ELSEWHERE",
        "WORKING_COPY_TOO_LARGE",
        "REVIEW_INCOMPLETE",
        "REVIEW_HAS_UNRESOLVED_TARGETS",
        "CHECKLIST_PENDING",
        "REVIEW_COORDINATE_OUT_OF_BOUNDS",
        "UNKNOWN_CANDIDATE_IDENTITY",
        "DUPLICATE_WALL_IDENTITY",
        "DUPLICATE_ROOM_IDENTITY",
        "DUPLICATE_SYMBOL_IDENTITY",
        "DUPLICATE_OPENING_IDENTITY",
        "DUPLICATE_FURNITURE_IDENTITY",
        "OPENING_HEIGHTS_INVALID",
        "SYMBOL_MAPPING_REQUIRED",
        "PROVISIONAL_SWITCH_COUNT_REQUIRES_CORRECTION",
        "APPROVED_GEOMETRY_EMPTY",
        "LAYOUT_REVIEW_NOT_APPROVED",
        "METRIC_INPUTS_UNRESOLVED",
        "SCALE_REFERENCE_MISMATCH",
        "STALE_LAYOUT_VERSION",
        "IDEMPOTENCY_KEY_CONFLICT",
        "WALL_DIMENSIONS_REQUIRED",
        "OBSERVED_WIRING_INCOMPLETE",
        "OBSERVED_WIRING_ELEVATION_REQUIRED",
    }
    code = error.code if error.code in public_codes else "DEMO_INTERPRETATION_FAILED"
    return HTTPException(
        status_code=status_code,
        detail={
            "error": {
                "code": code,
                "message": MESSAGES.get(error.code, GENERIC_MESSAGE),
                "details": {},
            }
        },
    )


def _review(record: PlanInterpretationRecord) -> PlanReviewResponse | None:
    if record.review is None or record.review_document is None:
        return None
    document = dict(record.review_document)
    candidate_run_id = document.pop("candidate_run_id", None)
    if candidate_run_id != record.run.candidate_run_id:
        raise PlanInterpretationError("REVIEW_INTEGRITY_FAILED")
    document.pop("opening_defaults", None)  # The editor uses today's sizes, in routing_context.
    document.pop("conduit_fill", None)  # And today's wires-per-conduit numbers.
    document.pop("homerun_fittings", None)
    document.pop("other_floor_ways", None)
    return PlanReviewResponse(
        id=record.review.id,
        candidate_run_id=record.run.candidate_run_id,
        revision_number=record.review.revision_number,
        reviewed_by_user_id=record.review.reviewed_by_user_id,
        created_at=record.review.created_at,
        **document,
    )


def _response(record: PlanInterpretationRecord) -> PlanInterpretationResponse:
    return PlanInterpretationResponse(
        candidate_run_id=record.run.candidate_run_id,
        processing_job_id=record.run.processing_job_id,
        floor_plan_id=record.run.floor_plan_id,
        floor_plan_page_id=record.run.floor_plan_page_id,
        candidate=record.candidate,
        review=_review(record),
        observed_wiring=record.observed_wiring or [],
        generated_wiring=record.generated_wiring or [],
        draft_wiring_limitations=record.draft_wiring_limitations or [],
        draft_walls=record.draft_walls,
        draft_review=record.draft_review,
        routing_context=record.routing_context or {},
    )


@router.get(
    "/api/floor-plans/{floor_plan_id}/interpretation",
    response_model=PlanInterpretationResponse,
)
def get_interpretation(
    floor_plan_id: Annotated[int, Path(gt=0)],
    processing_job_id: Annotated[int | None, Query(gt=0)] = None,
    current_user: User = Depends(require_roles("ADMIN", "DESIGNER")),
    session: Session = Depends(get_db),
) -> PlanInterpretationResponse:
    try:
        return _response(
            retrieve_interpretation(
                session,
                current_user=current_user,
                floor_plan_id=floor_plan_id,
                processing_job_id=processing_job_id,
            )
        )
    except PlanInterpretationError as error:
        raise _error(error) from None


WORKING_COPY_URL = "/api/floor-plans/{floor_plan_id}/interpretation/working-copy"


@router.get(WORKING_COPY_URL, response_model=WorkingCopyResponse | None)
def get_working_copy(
    floor_plan_id: Annotated[int, Path(gt=0)],
    processing_job_id: Annotated[int, Query(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
):
    try:
        return review_working_copy_service.read(session, current_user=current_user, floor_plan_id=floor_plan_id, processing_job_id=processing_job_id)
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.put(WORKING_COPY_URL, response_model=WorkingCopySaved)
def put_working_copy(
    payload: WorkingCopyRequest,
    floor_plan_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
):
    try:
        return review_working_copy_service.write(session, current_user=current_user, floor_plan_id=floor_plan_id, payload=payload)
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.delete(WORKING_COPY_URL, status_code=status.HTTP_204_NO_CONTENT)
def delete_working_copy(
    floor_plan_id: Annotated[int, Path(gt=0)],
    processing_job_id: Annotated[int, Query(gt=0)],
    version: Annotated[int, Query(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
) -> None:
    try:
        review_working_copy_service.discard(session, current_user=current_user, floor_plan_id=floor_plan_id, processing_job_id=processing_job_id, version=version)
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.post("/api/floor-plans/{floor_plan_id}/interpretation/placement-proposals", response_model=PlacementProposalResponse)
def post_placement_proposals(
    payload: PlacementProposalRequest,
    floor_plan_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
):
    """The devices VED's placement rules suggest for the plan on screen. Nothing is saved (T6.2)."""
    try:
        return placement_proposals.propose(session, current_user=current_user, floor_plan_id=floor_plan_id, payload=payload)
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.post("/api/floor-plans/{floor_plan_id}/interpretation/homerun-routes", response_model=HomerunRouteResponse)
def post_homerun_routes(
    payload: HomerunRouteRequest,
    floor_plan_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
):
    """The suggested ways from the homerun marks on screen to their panels. Nothing is saved."""
    try:
        return homerun_route_service.suggest(session, current_user=current_user, floor_plan_id=floor_plan_id, payload=payload)
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.get("/api/floor-plans/{floor_plan_id}/interpretation/other-floors", response_model=OtherFloorsResponse)
def get_other_floors(
    floor_plan_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
):
    """The plans of the project's other floors, with the panels a homerun can go to."""
    try:
        return other_floor_wiring.other_floors(session, current_user=current_user, floor_plan_id=floor_plan_id)
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.put("/api/floor-plans/{floor_plan_id}/interpretation/floor-height", status_code=status.HTTP_204_NO_CONTENT)
def put_floor_height(
    payload: FloorHeightRequest,
    floor_plan_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
):
    """How much higher this floor is than the floor of the other plan."""
    try:
        other_floor_wiring.save_height(session, current_user=current_user, floor_plan_id=floor_plan_id,
            other_floor_plan_id=payload.other_floor_plan_id, difference_meters=payload.difference_meters)
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.post("/api/floor-plans/{floor_plan_id}/interpretation/placement-hints", response_model=list[PlacementRuleReference])
def post_placement_hints(
    payload: PlacementHintRequest,
    floor_plan_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
):
    """What VED's placement rules say about a device in a room. Nothing is saved or refused (T6.3)."""
    try:
        return placement_proposals.hints(session, current_user=current_user, floor_plan_id=floor_plan_id, payload=payload)
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.post(
    "/api/floor-plans/{floor_plan_id}/interpretation/reviews",
    response_model=PlanInterpretationResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_interpretation_review(
    payload: PlanReviewRequest,
    floor_plan_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
) -> PlanInterpretationResponse:
    try:
        return _response(
            append_interpretation_review(
                session,
                current_user=current_user,
                floor_plan_id=floor_plan_id,
                payload=payload,
            )
        )
    except PlanInterpretationError as error:
        raise _error(error) from None


@router.post(
    "/api/projects/{project_id}/floors/{project_floor_id}/floor-plans/{floor_plan_id}/interpretation/layout",
    response_model=LayoutResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_interpretation_layout(
    payload: PlanLayoutSaveRequest,
    project_id: Annotated[int, Path(gt=0)],
    project_floor_id: Annotated[int, Path(gt=0)],
    floor_plan_id: Annotated[int, Path(gt=0)],
    current_user: User = Depends(require_roles("DESIGNER")),
    session: Session = Depends(get_db),
) -> LayoutResponse:
    try:
        record = save_approved_interpretation_layout(
            session,
            current_user=current_user,
            project_id=project_id,
            project_floor_id=project_floor_id,
            floor_plan_id=floor_plan_id,
            candidate_run_id=payload.candidate_run_id,
            review_revision_number=payload.review_revision_number,
            expected_layout_version_number=payload.expected_layout_version_number,
            idempotency_key=payload.idempotency_key,
        )
    except PlanInterpretationError as error:
        raise _error(error) from None
    return LayoutResponse(
        id=record.id,
        project_id=record.project_id,
        project_floor_id=record.project_floor_id,
        floor_plan_id=record.floor_plan_id,
        version_number=record.version_number,
        schema_version=record.schema_version,
        is_current=True,
        created_at=record.created_at,
        geometry=record.geometry.to_dict(),
        extension=record.extension.to_dict() if record.extension else None,
    )
