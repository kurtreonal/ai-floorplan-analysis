"""What a Client may read about their own project's visits and progress (24 December 2026)."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class ClientSiteVisit(BaseModel):
    """A visit without its notes, which are for the Admin and the Designer."""
    id: int
    scheduled_start: datetime
    scheduled_end: datetime
    status: Literal['scheduled', 'completed', 'cancelled']


class ClientHistoryEvent(BaseModel):
    """One thing that happened. The page writes the sentence; unused fields are null."""
    kind: Literal['request_sent', 'terms_agreed', 'request_returned', 'request_sent_again', 'design_started',
                  'visit_completed', 'plan_sent', 'plan_updated', 'quotation_sent', 'plan_decided',
                  'quotation_decided', 'work_started', 'work_completed']
    at: datetime
    # True when the signed-in Client did it, so the page can say "You".
    mine: bool = False
    by_name: str | None = None
    note: str | None = None
    version: int | None = None
    amount: str | None = None
    currency: str | None = None
    final_bid: bool | None = None
    decision: Literal['approved', 'rejected'] | None = None
