from datetime import datetime
from math import isfinite
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


DatabaseId = Annotated[int, Field(gt=0, le=9_223_372_036_854_775_807)]
MAXIMUM_LABEL_ITEMS = 5000
LabelItemId = Annotated[str, Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")]
Coordinate = Annotated[float, Field(ge=0, le=100_000)]
Extent = Annotated[float, Field(ge=2, le=100_000)]
PageState = Literal["unlabelled", "in_progress", "complete", "approved"]


class LabelItem(BaseModel):
    """One box in source-image pixels. A symbol names exactly one approved
    catalog entry or carries out-of-catalog legend wording; an ignore region
    names neither. Never a new class."""

    model_config = ConfigDict(extra="forbid")

    id: LabelItemId
    kind: Literal["symbol", "ignore"]
    x: Coordinate
    y: Coordinate
    width: Extent
    height: Extent
    catalog_legend_id: DatabaseId | None = None
    out_of_catalog_text: Annotated[str, Field(min_length=1, max_length=200)] | None = None

    @field_validator("x", "y", "width", "height")
    @classmethod
    def finite(cls, value: float) -> float:
        if not isfinite(value):
            raise ValueError("Coordinates must be finite.")
        return value

    @field_validator("out_of_catalog_text")
    @classmethod
    def normalized_text(cls, value: str | None) -> str | None:
        if value is not None and (value != value.strip() or any(
                not character.isprintable() for character in value)):
            raise ValueError("Out-of-catalog text must be trimmed printable text.")
        return value

    @model_validator(mode="after")
    def legend_matches_kind(self) -> "LabelItem":
        named = (self.catalog_legend_id is not None) + (self.out_of_catalog_text is not None)
        if self.kind == "symbol" and named != 1:
            raise ValueError("A symbol needs exactly one catalog entry or out-of-catalog text.")
        if self.kind == "ignore" and named:
            raise ValueError("An ignore region carries no legend.")
        return self


class LabellingRevisionWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    base_revision_number: Annotated[int, Field(ge=0, le=1_000_000)]
    items: Annotated[list[LabelItem], Field(max_length=MAXIMUM_LABEL_ITEMS)]
    mark_complete: bool = False

    @model_validator(mode="after")
    def unique_ids(self) -> "LabellingRevisionWrite":
        if len({item.id for item in self.items}) != len(self.items):
            raise ValueError("Label item ids must be unique.")
        return self


class LabellingSetCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, Field(min_length=1, max_length=120)]
    purpose: Literal["sealed_test", "validation", "training"]

    @field_validator("name")
    @classmethod
    def normalized_name(cls, value: str) -> str:
        if value != value.strip() or any(not character.isprintable() for character in value):
            raise ValueError("Set names must be trimmed printable text.")
        return value


class LabellingApprovalWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision_id: DatabaseId


class LabellingCapabilities(BaseModel):
    can_label: bool
    can_approve: bool


class LabellingSetSummary(BaseModel):
    id: DatabaseId
    name: str
    purpose: Literal["sealed_test", "validation", "training"]
    created_at: datetime
    page_count: int
    layout_page_count: int
    state_counts: dict[PageState, int]


class LabellingPageSummary(BaseModel):
    id: DatabaseId
    page_kind: Literal["layout", "legend"]
    project_group: str
    width: int
    height: int
    display_order: int
    state: PageState
    latest_revision_number: int
    annotation_count: int


class LabellingSetDetail(LabellingSetSummary):
    pages: list[LabellingPageSummary]


class LabellingRevisionRead(BaseModel):
    id: DatabaseId
    revision_number: int
    author_user_id: DatabaseId
    marked_complete: bool
    annotation_count: int
    payload_sha256: str
    created_at: datetime
    items: list[LabelItem]


class LabellingApprovalRead(BaseModel):
    revision_id: DatabaseId
    approved_by_user_id: DatabaseId
    approved_at: datetime
    is_latest: bool


class LabellingSuggestion(BaseModel):
    """One detector proposal offered to a labeller (training sets only). It
    becomes a label only when a person accepts it into a saved revision."""

    model_config = ConfigDict(extra="forbid")

    id: LabelItemId
    x: Coordinate
    y: Coordinate
    width: Extent
    height: Extent
    catalog_legend_id: DatabaseId
    score: Annotated[float, Field(ge=0, le=1)]
    model_class_id: Annotated[int, Field(ge=0, le=10_000)]


class LabellingSuggestionsRead(BaseModel):
    page_id: DatabaseId
    available: bool
    detector: dict[str, str] | None = None
    generated_at: datetime | None = None
    items: list[LabellingSuggestion]


class LabellingPageDetail(LabellingPageSummary):
    set_id: DatabaseId
    set_name: str
    set_purpose: Literal["sealed_test", "validation", "training"]
    legend_page_ids: list[DatabaseId]
    latest_revision: LabellingRevisionRead | None
    approval: LabellingApprovalRead | None
