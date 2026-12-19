from datetime import date, datetime
from decimal import Decimal
import hashlib
import json
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator
from app.services.layout_materials import LayoutType


ProjectStatus = Literal[
    "draft",
    "uploaded",
    "processing",
    "needs_review",
    "layout_ready",
    "routing_ready",
    "estimated",
    "report_ready",
    "archived",
]


ServiceType = Literal['new_construction', 'renovation', 'electrical_installation', 'maintenance_repair', 'data_installation', 'cctv_installation', 'other']
BlueprintAvailability = Literal['available_now', 'later', 'unavailable']
# T1.2: one category (single choice) plus at least one scope. Mirrors app/services/service_taxonomy.py.
ServiceCategory = Literal['new_construction', 'renovation', 'maintenance_repair']
ServiceScope = Literal['data', 'electrical', 'cctv']
PROJECT_DETAIL_FIELDS = ('name', 'client_name', 'location', 'contact_number', 'service_type', 'service_types', 'layout_type',
                         'service_type_other', 'service_category', 'service_scopes',
                         'preferred_start_date', 'blueprint_availability','allocated_budget','designer_instructions')

RETIRED_SERVICE_TYPES = 'Service types are retired; choose one service category and its scopes instead.'


def no_retired_service_types(model):
    """No write accepts the retired service fields; older stored values still read (A-07)."""
    if model.service_type == 'other' or 'other' in model.service_types or model.service_type_other:
        raise ValueError('Other is no longer a service; choose a category and scope instead.')
    if model.service_types or model.service_type:
        raise ValueError(RETIRED_SERVICE_TYPES)
    return model


def require_service_selection(model):
    """New writes: a category and at least one scope; the retired Other service is refused."""
    if not model.service_category:
        raise ValueError('Choose a service category.')
    if not model.service_scopes:
        raise ValueError('Choose at least one service scope: data, electrical or CCTV.')
    return no_retired_service_types(model)


def not_in_past(value):
    """A requested start date can be today or later (panel item S6)."""
    if value is not None and value < date.today():
        raise ValueError('Choose today or a later start date.')
    return value


class StartDate(BaseModel):
    """Validates a changed start date on edit; stored older dates stay readable."""
    preferred_start_date: date

    _not_past = field_validator('preferred_start_date')(not_in_past)


class ProjectMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    client_name: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=500)
    contact_number: str | None = Field(default=None, max_length=64)
    service_type: ServiceType | None = None
    service_types: list[ServiceType] = Field(default_factory=list, max_length=7)
    layout_type: LayoutType | None = None
    service_type_other: str | None = Field(default=None, max_length=255)
    service_category: ServiceCategory | None = None
    service_scopes: list[ServiceScope] = Field(default_factory=list, max_length=3)
    preferred_start_date: date | None = Field(default=None, ge=date(1000, 1, 1))
    blueprint_availability: BlueprintAvailability | None = None
    allocated_budget: Decimal | None=Field(default=None,ge=0,max_digits=14,decimal_places=2)

    @field_validator('service_scopes')
    @classmethod
    def distinct_scopes(cls, value):
        if len(set(value)) != len(value):
            raise ValueError('Choose each service scope once.')
        return value

    @field_validator('contact_number')
    @classmethod
    def meaningful_phone(cls,value):
        if value is not None and sum(c.isdigit() for c in value)<7:
            raise ValueError('Enter at least seven phone-number digits.')
        return value

    @field_validator('preferred_start_date', mode='before')
    @classmethod
    def date_only(cls, value):
        if value is not None and type(value) is not date and (
            not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value)
        ):
            raise ValueError('Use a date in YYYY-MM-DD format.')
        return value


class ProjectCreate(ProjectMetadata):
    blueprint_availability: BlueprintAvailability
    designer_instructions: str | None = Field(default=None, max_length=2000)
    allocated_budget: Decimal=Field(ge=0,max_digits=14,decimal_places=2)
    name: str = Field(min_length=1, max_length=255)
    client_id: int | None = Field(default=None, gt=0)
    designer_id: int | None = Field(default=None, gt=0)
    location: str = Field(min_length=1, max_length=500)
    contact_number: str = Field(min_length=7, max_length=64, pattern=r'^[+0-9() .\-]+$')

    @field_validator('preferred_start_date')
    @classmethod
    def start_date_not_past(cls, value):
        return not_in_past(value)

    @model_validator(mode='after')
    def service_selection(self):
        return require_service_selection(self)


class ProjectDetailsValidation(ProjectCreate):
    allocated_budget: Decimal | None=Field(default=None,ge=0,max_digits=14,decimal_places=2)

    @field_validator('preferred_start_date')
    @classmethod
    def start_date_not_past(cls, value):
        return value  # Merged stored details may hold an older date; edits are checked separately.

    @model_validator(mode='after')
    def service_selection(self):
        return self  # Older projects may have no category yet; edits to it are checked separately.


class ServiceSelection(BaseModel):
    """An edit that changes the category or scopes must leave a complete selection."""
    service_category: ServiceCategory
    service_scopes: list[ServiceScope] = Field(min_length=1, max_length=3)


class ProjectUpdate(ProjectMetadata):
    designer_instructions: str | None = Field(default=None, max_length=2000)
    name: str | None = Field(default=None, min_length=1, max_length=255)
    expected_details_revision: str = Field(pattern=r'^[a-f0-9]{64}$')

    @model_validator(mode='after')
    def no_retired_other_service(self):
        return no_retired_service_types(self)

    @field_validator('blueprint_availability')
    @classmethod
    def availability_cannot_be_cleared(cls, value):
        if value is None:
            raise ValueError('Choose the floor-plan availability.')
        return value

    @field_validator('allocated_budget')
    @classmethod
    def budget_cannot_be_cleared(cls,value):
        if value is None:raise ValueError('Enter an allocated budget.')
        return value

    @field_validator('name', mode='before')
    @classmethod
    def name_cannot_be_cleared(cls, value):
        if value is None:
            raise ValueError('Project name is required.')
        return value


class WorkflowMove(BaseModel):
    """Admin moves a project to another workflow stage (checked against the allowed moves)."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    stage: Literal['submitted', 'for_validation', 'returned_to_client', 'site_visit_scheduled', 'for_quotation',
                   'for_design', 'for_review', 'for_approval', 'client_approved', 'client_rejected',
                   'bid_finalized', 'in_progress', 'completed']
    note: str | None = Field(default=None, max_length=500)


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    client_id: int | None = None
    designer_name: str | None = None
    name: str
    status: ProjectStatus
    client_name: str | None
    location: str | None
    contact_number: str | None
    service_type: ServiceType | None
    service_types: list[ServiceType] = Field(default_factory=list)
    service_category: ServiceCategory | None = None
    service_scopes: list[ServiceScope] = Field(default_factory=list)
    allowed_layout_types: list[Literal['lighting', 'power', 'data']] = Field(default_factory=lambda: ['lighting', 'power', 'data'])
    layout_type: LayoutType | None = None
    allocated_budget: Decimal | None=None
    intake_status: str = 'assigned'
    workflow_stage: str | None = None
    workflow_stage_label: str | None = None
    preferred_designer_id: int | None = None
    preferred_designer_name: str | None = None
    service_type_other: str | None
    preferred_start_date: date | None
    blueprint_availability: BlueprintAvailability | None
    designer_instructions: str | None = None
    created_at: datetime
    updated_at: datetime

    @computed_field
    @property
    def details_revision(self) -> str:
        # Content-based concurrency works even when MySQL timestamps have second precision.
        values = {key: getattr(self, key) for key in PROJECT_DETAIL_FIELDS}
        return hashlib.sha256(json.dumps(values, sort_keys=True, default=str).encode()).hexdigest()
