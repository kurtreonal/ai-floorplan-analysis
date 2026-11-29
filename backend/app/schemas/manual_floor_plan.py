from typing import Annotated
from uuid import UUID
import math

from pydantic import BaseModel, ConfigDict, Field, StrictFloat, StrictInt, field_validator

from app.services.layout_materials import LayoutType

Dimension = Annotated[StrictFloat | StrictInt, Field(ge=1, le=200, allow_inf_nan=False)]


class ManualFloorPlanCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    project_floor_id: Annotated[int, Field(gt=0, strict=True)]
    request_id: UUID
    width_meters: Dimension
    length_meters: Dimension
    layout_types: list[LayoutType] = Field(min_length=1, max_length=3)

    @field_validator('width_meters', 'length_meters')
    @classmethod
    def tenths(cls, value):
        if not math.isclose(value * 10, round(value * 10), abs_tol=1e-7, rel_tol=0):
            raise ValueError('Enter dimensions in steps of 0.1 mtrs.')
        return value


class ManualFloorPlanResponse(BaseModel):
    id: int
    project_floor_id: int
    processing_job_id: int
