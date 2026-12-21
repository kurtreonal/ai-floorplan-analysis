"""Request body for a quotation version (T3.3)."""
from datetime import date
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class QuotationCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    scope_summary: str = Field(min_length=1, max_length=2000)
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    currency: str = Field(pattern=r'^[A-Z]{3}$')
    valid_until: date | None = None

    @field_validator('scope_summary')
    @classmethod
    def _summary(cls, value):
        value = value.strip()
        if not value:
            raise ValueError('Describe the quoted scope.')
        return value

    @field_validator('valid_until')
    @classmethod
    def _valid_until(cls, value):
        if value is not None and value < date.today():
            raise ValueError('Choose a validity date from today on.')
        return value
