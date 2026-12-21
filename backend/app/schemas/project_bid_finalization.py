"""Request body for finalizing a bid (T3.4)."""
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class BidFinalizationCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    # Entered by the Admin when finalizing, not computed from geometry (owner answer Q7).
    floor_area_square_meters: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
