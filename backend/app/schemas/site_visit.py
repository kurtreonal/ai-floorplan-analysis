"""Site visit requests and responses (ticket T3.2). Times are local wall-clock times."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _local(value):
    """Store naive local time; an offset-aware value is converted to the server's local time."""
    return value.astimezone().replace(tzinfo=None) if value.tzinfo else value


class SiteVisitCreate(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    scheduled_start: datetime
    scheduled_end: datetime
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator('scheduled_start', 'scheduled_end')
    @classmethod
    def local_times(cls, value):
        return _local(value)


class SiteVisitUpdate(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    status: Literal['completed', 'cancelled']
    notes: str | None = Field(default=None, max_length=1000)
