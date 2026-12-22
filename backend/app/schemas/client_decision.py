"""Request body for a Client's decision on a published version (T4.1)."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ClientDecisionCreate(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    subject_type: Literal['publication', 'quotation']
    subject_id: int = Field(gt=0)
    decision: Literal['approved', 'rejected']
    reason: str | None = Field(default=None, max_length=1000)

    @model_validator(mode='after')
    def _rejecting_needs_a_reason(self):
        self.reason = self.reason or None
        if self.decision == 'rejected' and not self.reason:
            raise ValueError('Tell VED why you are rejecting this.')
        return self
