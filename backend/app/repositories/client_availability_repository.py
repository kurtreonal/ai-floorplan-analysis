from sqlalchemy import select

from app.models.client_availability import ClientAvailabilitySlot as Slot
from app.models.client_workflow import ProjectAssignment


def upcoming(db, project_id, now):
    """Slots that have not ended, in time order, entered by the project's current Client."""
    return db.scalars(select(Slot).join(ProjectAssignment, ProjectAssignment.project_id == Slot.project_id).where(
        Slot.project_id == project_id, Slot.client_user_id == ProjectAssignment.client_id, Slot.ends_at > now)
        .order_by(Slot.starts_at, Slot.id)).all()
