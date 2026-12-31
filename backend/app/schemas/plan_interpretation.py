from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictFloat, StrictInt, StringConstraints, model_validator, model_serializer

from app.ai.floor_plan_interpretation.candidate import FloorPlanInterpretationCandidate
from app.geometry.canonical import FLOOR_FINISHES
from app.geometry.device_mounting import VED_CENTER_HEIGHTS
from app.geometry.furniture import FURNITURE_KINDS


Finite = Annotated[StrictInt | StrictFloat, Field(ge=0, le=1_000_000, allow_inf_nan=False)]
Positive = Annotated[StrictInt | StrictFloat, Field(gt=0, le=1_000, allow_inf_nan=False)]
EntityId = Annotated[
    str,
    Field(
        pattern=r"^(wall|room|symbol|opening|panel|scale|route|wiring|segment|manual-wall|manual-room|manual-symbol|manual-opening|manual-panel|manual-scale|manual-route|manual-wiring)-[0-9]{4}$"
    ),
]
ReviewDisposition = Literal["accepted", "corrected", "added", "rejected", "unresolved"]
MarkerState = Literal["complete", "pending", "not_applicable"]


class PlanSchema(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


OpeningSwing = Literal['start_left', 'start_right', 'end_left', 'end_right']


class PlanPoint(PlanSchema):
    x: Finite
    y: Finite


class PlanWallReview(PlanSchema):
    id: EntityId
    disposition: ReviewDisposition
    start: PlanPoint
    end: PlanPoint
    estimated_thickness_pixels: Positive | None = None
    thickness_meters: Positive | None = None
    height_meters: Positive | None = None

    @model_serializer(mode='wrap')
    def optional_width(self,handler):
        value=handler(self)
        if self.estimated_thickness_pixels is None:value.pop('estimated_thickness_pixels',None)
        for key in ('thickness_meters','height_meters'):
            if getattr(self,key) is None:value.pop(key,None)
        return value

    @model_validator(mode="after")
    def nonzero(self):
        if self.start == self.end:
            raise ValueError("Wall endpoints must differ.")
        return self


class PlanRoomReview(PlanSchema):
    id: EntityId
    disposition: ReviewDisposition
    name: Annotated[str, Field(min_length=1, max_length=255)] | None = None
    boundary: Annotated[list[PlanPoint], Field(min_length=3, max_length=256)]
    # How the floor looks in 3D. Unset means by the room's name. Never a material.
    floor_finish: Literal[FLOOR_FINISHES] | None = None

    @model_serializer(mode='wrap')
    def omit_unset_floor(self, handler):
        value = handler(self)
        if self.floor_finish is None: value.pop('floor_finish', None)
        return value


class HomerunOtherFloor(PlanSchema):
    """A panel on another floor, and the place where the wires go through, on this plan and on the panel's plan."""
    center: PlanPoint
    floor_plan_id: Annotated[StrictInt, Field(gt=0)]
    floor_plan_page_id: Annotated[StrictInt, Field(gt=0)]
    panel_id: EntityId
    other_center: PlanPoint


class PlanSymbolReview(PlanSchema):
    id: EntityId
    disposition: ReviewDisposition
    center: PlanPoint
    symbol_legend_id: Annotated[StrictInt, Field(gt=0)] | None = None
    custom_unit_price: Annotated[StrictInt | StrictFloat, Field(ge=0, le=1_000_000_000, allow_inf_nan=False)] | None = None
    mounting_height_meters: Annotated[StrictInt | StrictFloat, Field(ge=0, le=100, allow_inf_nan=False)] | None = None
    mounting_wall_id: EntityId | None = None
    mounting_reference: Literal['device_center','box_bottom','connection_terminal','legacy_unspecified'] | None = None
    mounting_height_source: Literal['ved_default','ved_automatic','drawing','designer'] | None = None
    terminal_offset_meters: Annotated[StrictInt | StrictFloat, Field(ge=-10, le=10, allow_inf_nan=False)] | None = None
    gang_count_confirmed: StrictBool = False
    # Homerun marks only: the panelboard symbol a designer chose when the drawing has several.
    homerun_panel_id: EntityId | None = None
    homerun_other_floor: HomerunOtherFloor | None = None
    # Panels only: the letters a designer gives a panel, such as LP. Nothing reads them from the drawing.
    panel_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)] | None = None

    @model_serializer(mode='wrap')
    def omit_unset_gang_confirmation(self, handler):
        value=handler(self)
        if not self.gang_count_confirmed:value.pop('gang_count_confirmed',None)
        for key in ('mounting_reference','mounting_height_source','terminal_offset_meters','homerun_panel_id','homerun_other_floor','panel_name'):
            if getattr(self,key) is None:value.pop(key,None)
        return value


class PlacementRuleReference(PlanSchema):
    """The rule a proposal comes from. A version of the rules never changes, so neither does this."""
    version: Annotated[StrictInt, Field(gt=0)]
    id: Annotated[str, Field(min_length=1, max_length=64)]
    description: Annotated[str, Field(min_length=1, max_length=500)]
    source: Annotated[str, Field(min_length=1, max_length=200)]
    status: Literal['reference', 'confirmed']


class PlanProposedSymbol(PlanSchema):
    """A device the placement rules suggest (T6.2). It is not on the plan until a Designer accepts it,
    and then it moves to `symbols` under the same id."""
    id: Annotated[str, Field(pattern=r"^manual-symbol-[0-9]{4}$")]
    disposition: Literal['unresolved']
    center: PlanPoint
    symbol_legend_id: Annotated[StrictInt, Field(gt=0)]
    rule: PlacementRuleReference


class PlanOpeningReview(PlanSchema):
    id: EntityId
    disposition: ReviewDisposition
    kind: Literal["door", "window"]
    points: Annotated[list[PlanPoint], Field(min_length=2, max_length=256)]
    # Unset means the shared default applies. Swing names the end with the hinges and the
    # side the door opens to, looking from the first point to the second.
    sill_height_meters: Annotated[StrictInt | StrictFloat, Field(ge=0, le=100, allow_inf_nan=False)] | None = None
    top_height_meters: Annotated[StrictInt | StrictFloat, Field(gt=0, le=100, allow_inf_nan=False)] | None = None
    swing: OpeningSwing | None = None

    @model_validator(mode='after')
    def possible_opening(self):
        if None not in (self.sill_height_meters, self.top_height_meters) and self.top_height_meters <= self.sill_height_meters:
            raise ValueError('The top of an opening must be above its bottom.')
        if self.swing is not None and self.kind != 'door':
            raise ValueError('Only a door has a swing.')
        return self

    @model_serializer(mode='wrap')
    def omit_unset_details(self, handler):
        value = handler(self)
        for key in ('sill_height_meters', 'top_height_meters', 'swing'):
            if getattr(self, key) is None: value.pop(key, None)
        return value


FurnitureSide = Annotated[StrictInt | StrictFloat, Field(ge=.1, le=10, allow_inf_nan=False)]
FurnitureHeight = Annotated[StrictInt | StrictFloat, Field(ge=.005, le=5, allow_inf_nan=False)]  # A rug is almost flat.


class PlanFurniture(PlanSchema):
    """A piece of furniture on the plan. Only a look: never a material, a quantity, a price or part of a route."""
    id: Annotated[str, Field(pattern=r"^furniture-[0-9]{4}$")]
    kind: Literal[FURNITURE_KINDS]
    center: PlanPoint
    # Clockwise on the plan. With 0 its back is up and its front is down.
    turn_degrees: Annotated[StrictInt | StrictFloat, Field(ge=0, lt=360, allow_inf_nan=False)]
    # Width, depth and height, only when a Designer changed them. Unset means the usual size of its kind.
    size_meters: tuple[FurnitureSide, FurnitureSide, FurnitureHeight] | None = None
    source: Literal['manual', 'detected']

    @model_serializer(mode='wrap')
    def omit_usual_size(self, handler):
        value = handler(self)
        if self.size_meters is None: value.pop('size_meters', None)
        return value


class PlanPanelReview(PlanSchema):
    id: EntityId
    disposition: ReviewDisposition
    name: Annotated[str, Field(min_length=1, max_length=255)] | None = None
    points: Annotated[list[PlanPoint], Field(min_length=2, max_length=256)]


class PlanScaleEvidenceReview(PlanSchema):
    id: EntityId
    disposition: ReviewDisposition
    text: Annotated[str, Field(min_length=1, max_length=1000)]
    measured_pixels: Annotated[StrictInt | StrictFloat, Field(gt=0, le=100_000)]
    real_world_meters: Annotated[StrictInt | StrictFloat, Field(gt=0, le=10_000)]


class PlanDeviceAttachment(PlanSchema):
    symbol_id: EntityId
    terminal_id: Annotated[str, Field(pattern=r'^[A-Za-z0-9_.:-]{1,128}$')] | None = None
    point_index: Annotated[StrictInt, Field(ge=0, le=2047)]
    provenance: Literal['designer_attachment', 'source_supported_proposal'] = 'designer_attachment'
    source_connection_id: Annotated[str, Field(pattern=r'^connection-[0-9]{4,}$')] | None = None
    source_candidate_run_id: Annotated[str, Field(pattern=r'^[0-9a-f]{32}$')] | None = None
    evidence_kind: Literal['boundary_contact', 'symbol_occlusion', 'inline_device'] | None = None
    observed_anchor: PlanPoint | None = None
    geometry_version: Literal['center_replace_v0','source_preserving_v1'] = 'center_replace_v0'

    @model_validator(mode='after')
    def source_contact(self):
        if self.provenance == 'source_supported_proposal' and any(value is None for value in (
            self.source_connection_id,self.source_candidate_run_id,self.evidence_kind,self.observed_anchor)):
            raise ValueError('Source proposals require retained run, contact and anchor evidence.')
        return self

    @model_serializer
    def serialize_attachment(self):
        result=dict(symbol_id=self.symbol_id,point_index=self.point_index)
        if self.terminal_id is not None: result['terminal_id'] = self.terminal_id
        if self.provenance == 'source_supported_proposal':
            result.update(provenance=self.provenance,source_connection_id=self.source_connection_id,
                source_candidate_run_id=self.source_candidate_run_id,evidence_kind=self.evidence_kind,
                observed_anchor=self.observed_anchor.model_dump())
            if self.geometry_version != 'center_replace_v0':result['geometry_version']=self.geometry_version
        return result


class PlanJunctionAttachment(PlanSchema):
    junction_id: Annotated[str, Field(pattern=r'^junction-[0-9]{4}$')]
    point_index: Annotated[StrictInt, Field(ge=0, le=2047)]
    source_candidate_run_id: Annotated[str, Field(pattern=r'^[0-9a-f]{32}$')] | None = None
    source_junction_id: Annotated[str, Field(pattern=r'^junction-[0-9]{4}$')] | None = None
    observed_anchor: PlanPoint | None = None

    @model_validator(mode='after')
    def complete_source_evidence(self):
        fields=(self.source_candidate_run_id,self.source_junction_id,self.observed_anchor)
        if any(v is not None for v in fields) and any(v is None for v in fields):
            raise ValueError('Source junction proposals require their run, junction and observed anchor.')
        return self

    @model_serializer(mode='wrap')
    def compatible_shape(self,handler):
        value=handler(self)
        return {key:item for key,item in value.items() if item is not None}


class PlanObservedWiringReview(PlanSchema):
    id: EntityId
    disposition: ReviewDisposition
    points: Annotated[list[PlanPoint], Field(min_length=2, max_length=2048)]
    completeness: Literal["complete", "partial", "unreadable"]
    elevation_meters: Annotated[StrictInt | StrictFloat, Field(ge=-1000, le=10000, allow_inf_nan=False)] | None = None
    height_above_floor_meters: Annotated[StrictInt | StrictFloat, Field(ge=-1000, le=10000, allow_inf_nan=False)] | None = None
    conductor_count: Annotated[StrictInt,Field(ge=1,le=1000)] | None = None
    line_style: Literal["solid", "dashed", "unknown"] = "unknown"
    installation_method: Literal["concealed_under_floor", "concealed_in_ceiling", "unknown"] = "unknown"
    wiring_legend_id: Annotated[StrictInt, Field(gt=0)] | None = None
    wiring_legend_name: Annotated[str, Field(max_length=255)] | None = None
    device_attachments: Annotated[list[PlanDeviceAttachment], Field(max_length=512)] = []
    junction_attachments: Annotated[list[PlanJunctionAttachment], Field(max_length=512)] = []
    circuit_id: Annotated[str, Field(min_length=1, max_length=80)] | None = None
    vertex_ids: Annotated[list[Annotated[str, Field(pattern=r'^[A-Za-z0-9_.:-]{1,160}$')]], Field(max_length=2048)] | None = None
    network_lineage: Annotated[list[EntityId], Field(max_length=2048)] | None = None
    path_origin: Literal['manual'] | None = None
    source_evidence_required: StrictBool = False
    # The drawing does not say where the wire runs, so it is counted in the ceiling, as an estimate.
    place_assumed: StrictBool = False
    auto_connect_disabled_endpoints: Annotated[list[Annotated[StrictInt, Field(ge=0, le=2047)]], Field(max_length=512)] = []

    @model_validator(mode="after")
    def endpoint_attachments(self):
        if self.vertex_ids is not None:
            if len(self.vertex_ids) != len(self.points): raise ValueError('Vertex identities must match the path.')
            positions={}
            for identity,point in zip(self.vertex_ids,self.points):
                if identity in positions and positions[identity] != point: raise ValueError('A shared vertex requires one position.')
                positions[identity]=point
        indices = [a.point_index for a in self.device_attachments]
        if len(indices) != len(set(indices)) or any(i >= len(self.points) for i in indices):
            raise ValueError('Attachments require distinct wire vertices.')
        disabled = self.auto_connect_disabled_endpoints
        if len(disabled) != len(set(disabled)) or any(i >= len(self.points) for i in disabled) or set(disabled) & set(indices):
            raise ValueError('Disabled automatic contacts require unattached vertices.')
        junctions = [a.point_index for a in self.junction_attachments]
        if len(junctions) != len(set(junctions)) or any(i >= len(self.points) for i in junctions) or set(junctions) & set(indices):
            raise ValueError('Junctions require distinct vertices without device bindings.')
        return self

    @model_serializer(mode='wrap')
    def preserve_legacy_shape(self, handler):
        value = handler(self)
        if not self.junction_attachments: value.pop('junction_attachments', None)
        if self.circuit_id is None: value.pop('circuit_id', None)
        if self.vertex_ids is None: value.pop('vertex_ids', None)
        if self.network_lineage is None: value.pop('network_lineage', None)
        if self.path_origin is None: value.pop('path_origin', None)
        if not (self.place_assumed and self.installation_method == 'concealed_in_ceiling'): value.pop('place_assumed', None)
        # A route that is accepted has an answer, so its panel is no guess any more.
        if not (value.get('panel_guess') and value.get('assignment_state')): value.pop('panel_guess', None)
        if not value.get('conduit_separate'): value.pop('conduit_separate', None)
        if value.get('assignment_state') is None: value.pop('assignment_state',None)
        if self.height_above_floor_meters is None:value.pop('height_above_floor_meters',None)
        if self.conductor_count is None:value.pop('conductor_count',None)
        return value


class PlanGeneratedWiringReview(PlanObservedWiringReview):
    """Editable, unmeasured routing draft; never an observed or approved circuit."""
    algorithm: Literal["astar"]
    source_device_id: EntityId
    target_id: EntityId
    # "other_floor" ends where the wires go through to the panel's floor. Its target is the mark itself, which says where that is.
    target_kind: Literal["visible_trace", "device", "other_floor"]
    suppression_reason: Literal["redundant_observed_connection"] | None = None
    assignment_state: Literal['unresolved'] | None = None
    # The plan has several panels and the software picked this one. A designer still has to confirm it.
    panel_guess: StrictBool = False
    # A designer's choice: this homerun keeps its own conduit, also where it could share one.
    conduit_separate: StrictBool = False

    @model_validator(mode="after")
    def generated_identity(self):
        if self.path_origin is not None:
            raise ValueError('A generated route cannot be relabelled as manual wiring.')
        if not self.id.startswith("manual-route-"):
            raise ValueError("Generated draft wiring requires its own identity.")
        if any(a == b for a,b in zip(self.points,self.points[1:])):
            raise ValueError("Consecutive wiring points must differ.")
        return self


class PlanCompletenessChecklist(PlanSchema):
    symbols: MarkerState = "complete"
    walls: MarkerState = "complete"
    rooms: MarkerState = "complete"
    openings: MarkerState = "not_applicable"
    panels: MarkerState = "not_applicable"
    scale_evidence: MarkerState = "not_applicable"
    observed_wiring: MarkerState = "not_applicable"

    @property
    def complete(self) -> bool:
        return "pending" not in (
            self.symbols,
            self.walls,
            self.rooms,
            self.openings,
            self.panels,
            self.scale_evidence,
            self.observed_wiring,
        )


class WorkingCopyDraft(PlanSchema):
    """The editor's own lists as they are, half-drawn things too. The strict checks run when the plan is saved."""
    walls: list[dict[str, Any]]
    rooms: list[dict[str, Any]]
    symbols: list[dict[str, Any]]
    wirings: list[dict[str, Any]]
    openings: list[dict[str, Any]]
    proposals: list[dict[str, Any]] = []  # Copies made before T6.2 have none.
    furniture: list[dict[str, Any]] = []  # And none made before the furniture tool.


class WorkingCopyRequest(PlanSchema):
    candidate_run_id: Annotated[str, Field(min_length=1, max_length=200)]
    base_revision_number: Annotated[StrictInt, Field(ge=0)]
    # The version this window read or wrote last; 0 for the first one.
    expected_version: Annotated[StrictInt, Field(ge=0)]
    draft: WorkingCopyDraft


class WorkingCopySaved(PlanSchema):
    version: int
    updated_at: datetime


class WorkingCopyResponse(WorkingCopySaved):
    draft: WorkingCopyDraft


class PlanDatasetApprovalDecision(PlanSchema):
    decision: Literal["approved", "rejected"]
    assignment_id: Annotated[StrictInt, Field(gt=0)]
    approver_user_id: Annotated[StrictInt, Field(gt=0)]
    decided_at: datetime
    decision_notes: Annotated[str, Field(min_length=1, max_length=2000)]


class PlanReviewRequest(PlanSchema):
    candidate_run_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]
    expected_revision_number: Annotated[StrictInt, Field(gt=0)] | None
    review_complete: StrictBool
    approved_for_layout: StrictBool
    wall_thickness_meters: Positive | None
    wall_height_meters: Positive | None
    evidence_notes: Annotated[str, Field(min_length=1, max_length=1000)]
    walls: Annotated[list[PlanWallReview], Field(max_length=2048)]
    rooms: Annotated[list[PlanRoomReview], Field(max_length=2048)]
    symbols: Annotated[list[PlanSymbolReview], Field(max_length=2048)]
    openings: Annotated[list[PlanOpeningReview], Field(max_length=2048)] = []
    proposed_symbols: Annotated[list[PlanProposedSymbol], Field(max_length=2048)] = []
    panels: Annotated[list[PlanPanelReview], Field(max_length=2048)] = []
    scale_evidence: Annotated[list[PlanScaleEvidenceReview], Field(max_length=2048)] = []
    observed_wiring: Annotated[list[PlanObservedWiringReview], Field(max_length=2048)] = []
    generated_wiring: Annotated[list[PlanGeneratedWiringReview], Field(max_length=2048)] = []
    furniture: Annotated[list[PlanFurniture], Field(max_length=1000)] = []
    checklist: PlanCompletenessChecklist | None = None
    # Kept only so stored documents and internal callers that send null still validate.
    # Dataset approval is PRE10 authority: an assigned VED AI Dataset Approver records
    # it separately. A review save must never carry one (AGENTS.md section 12).
    dataset_approval: PlanDatasetApprovalDecision | None = None

    @model_validator(mode="after")
    def dataset_approval_is_not_client_authority(self):
        if self.dataset_approval is not None:
            raise ValueError("Dataset approval cannot be submitted with a review.")
        return self

    @model_validator(mode="after")
    def approval_is_explicit(self):
        from app.geometry.wire_network import wire_networks
        wire_networks([w.model_dump(mode='json') for w in self.observed_wiring]
            + [dict(w.model_dump(mode='json'),origin='generated') for w in self.generated_wiring])
        if self.approved_for_layout and not self.review_complete:
            raise ValueError("Layout approval requires completed review.")
        dimensions = (self.wall_thickness_meters, self.wall_height_meters)
        if self.approved_for_layout and any(value is None for value in dimensions):
            raise ValueError("Layout approval requires explicit wall dimensions.")
        return self


class PlanReviewedSymbol(PlanSymbolReview):
    class_id: int | None = None
    class_name: str | None = None


class PlanReviewResponse(PlanSchema):
    id: int
    candidate_run_id: str
    revision_number: int
    reviewed_by_user_id: int
    review_complete: bool
    approved_for_layout: bool
    wall_thickness_meters: float | None = None
    wall_height_meters: float | None = None
    evidence_notes: str
    walls: list[PlanWallReview] = []
    rooms: list[PlanRoomReview] = []
    symbols: list[PlanReviewedSymbol] = []
    openings: list[PlanOpeningReview] = []
    proposed_symbols: list[PlanProposedSymbol] = []
    panels: list[PlanPanelReview] = []
    scale_evidence: list[PlanScaleEvidenceReview] = []
    observed_wiring: list[PlanObservedWiringReview] = []
    generated_wiring: list[PlanGeneratedWiringReview] = []
    furniture: list[PlanFurniture] = []
    checklist: PlanCompletenessChecklist | None = None
    dataset_approval: PlanDatasetApprovalDecision | None = None
    created_at: datetime


class PlanRoutingContext(PlanSchema):
    scale_basis: Literal['unresolved','measured_page','ved_paper_ratio_draft','paper_ruler_draft','pdf_page_ratio','full_sheet_ratio','estimated_paper'] = 'unresolved'
    scale_approved: bool = False
    scale_reason: str | None = None
    paper_size: str | None = None
    scale_denominator: float | None = None
    custom_width_mm: float | None = None
    custom_height_mm: float | None = None
    paper_ruler: dict | None = None
    measured_ruler: dict | None = None
    source_width_mm: float | None = None
    source_height_mm: float | None = None
    multiple_scale_views: bool = False
    display_sheet: dict | None = None
    measurement_state: Literal['source_sheet','known_reference','estimated','needs_reference']='needs_reference'
    estimated: bool=False
    ratio_assumed: bool=False
    assumed_paper_size:str|None=None
    measurement_binding:dict|None=None
    service_height_above_floor_meters:float|None=None
    height_mode:Literal['automatic','custom']='custom'
    height_basis:Literal['assumed','custom']='custom'
    ceiling_height_meters:float|None=None
    applied_defaults_revision:int|None=None
    mounting_defaults: dict[str,float] = Field(default_factory=lambda:dict(VED_CENTER_HEIGHTS))
    opening_defaults: dict[str,float] | None = None
    pixels_per_meter: Annotated[StrictInt | StrictFloat, Field(gt=0, le=1_000_000, allow_inf_nan=False)] | None = None
    floor_elevation_meters: Annotated[float, Field(ge=-10000, le=10000, allow_inf_nan=False)] | None = None


class PlanInterpretationResponse(PlanSchema):
    candidate_run_id: str
    processing_job_id: int
    floor_plan_id: int
    floor_plan_page_id: int
    candidate: FloorPlanInterpretationCandidate
    review: PlanReviewResponse | None
    observed_wiring: list[PlanObservedWiringReview] = []
    generated_wiring: list[PlanGeneratedWiringReview] = []
    draft_wiring_limitations: list[str] = []
    draft_walls: list[PlanWallReview] | None = None
    draft_review: dict | None = None
    routing_context: PlanRoutingContext = PlanRoutingContext()


class PlacementProposalRequest(PlanSchema):
    """The plan as it is on screen, saved or not."""
    candidate_run_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]
    first_number: Annotated[StrictInt, Field(ge=1, le=9999)]  # the first free number of a manual device
    walls: Annotated[list[PlanWallReview], Field(max_length=2048)]
    rooms: Annotated[list[PlanRoomReview], Field(max_length=512)]
    symbols: Annotated[list[PlanSymbolReview], Field(max_length=2048)]
    openings: Annotated[list[PlanOpeningReview], Field(max_length=2048)] = []


class PlacementRuleResult(PlanSchema):
    rule: PlacementRuleReference
    count: int
    notes: list[str]


class PlacementProposalResponse(PlanSchema):
    version: int
    proposed_symbols: list[PlanProposedSymbol]
    rules: list[PlacementRuleResult]


class PlacementHintRequest(PlanSchema):
    symbol_legend_id: Annotated[StrictInt, Field(gt=0)]
    room_name: Annotated[str, Field(min_length=1, max_length=255)] | None = None


class HomerunRouteRequest(PlanSchema):
    """The plan as it is on screen, saved or not."""
    candidate_run_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]
    walls: Annotated[list[PlanWallReview], Field(max_length=2048)]
    rooms: Annotated[list[PlanRoomReview], Field(max_length=2048)]
    symbols: Annotated[list[PlanSymbolReview], Field(max_length=2048)]
    observed_wiring: Annotated[list[PlanObservedWiringReview], Field(max_length=2048)] = []
    generated_wiring: Annotated[list[PlanGeneratedWiringReview], Field(max_length=2048)] = []


class OtherFloorPanel(PlanSchema):
    id: str
    name: str
    center: PlanPoint


class OtherFloorPlan(PlanSchema):
    floor_plan_id: int
    floor_plan_page_id: int
    processing_job_id: int
    floor_name: str
    plan_name: str
    # How much higher this plan's floor is than that one. None until a Designer types it.
    height_difference_meters: float | None
    width: int
    height: int
    panels: list[OtherFloorPanel]


class OtherFloorsResponse(PlanSchema):
    floor_name: str
    plans: list[OtherFloorPlan]


class FloorHeightRequest(PlanSchema):
    other_floor_plan_id: Annotated[StrictInt, Field(gt=0)]
    # Below zero when the panel's floor is the higher one. Never zero: these are two floors.
    difference_meters: Annotated[StrictInt | StrictFloat, Field(ge=-1000, le=1000, allow_inf_nan=False)]

    @model_validator(mode='after')
    def two_floors(self):
        if abs(self.difference_meters) < .1:
            raise ValueError('Two floors are not at the same height.')
        return self


class HomerunJoin(PlanSchema):
    """An arrow on the drawing that a suggested route now starts from."""
    wire_id: str
    junction_attachments: list[dict[str, object]]


class HomerunRouteResponse(PlanSchema):
    routes: list[dict[str, object]]
    dropped: list[str]
    joined: list[HomerunJoin]
    notes: list[str]


class PlanLayoutSaveRequest(PlanSchema):
    candidate_run_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]
    review_revision_number: Annotated[StrictInt, Field(gt=0)]
    expected_layout_version_number: Annotated[StrictInt, Field(gt=0)] | None
    idempotency_key: Annotated[
        str,
        Field(pattern=r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"),
    ]
