from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ProjectMessageCreate(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    body: str = Field(min_length=1, max_length=2000)
    request_id: UUID


class ProjectMessagesRead(BaseModel):
    model_config = ConfigDict(extra='forbid')
    project_id: int = Field(gt=0, strict=True)
    through_id: int = Field(ge=0, strict=True)
