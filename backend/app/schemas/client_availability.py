"""Client availability requests (ticket T5.2). Times are local wall-clock times, to the minute."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_validator

from app.schemas.site_visit import _local


class AvailabilityCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    starts_at: datetime
    ends_at: datetime

    @field_validator('starts_at', 'ends_at')
    @classmethod
    def local_minute(cls, value):
        try:
            return _local(value).replace(second=0, microsecond=0)
        except (OSError, OverflowError, ValueError):
            raise ValueError('Enter a valid date and time.') from None
