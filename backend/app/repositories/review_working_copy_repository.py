from sqlalchemy import delete, select

from app.models import ReviewWorkingCopy


def find(session, *, run_id, user_id, lock=False):
    query = select(ReviewWorkingCopy).where(ReviewWorkingCopy.interpretation_run_id == run_id, ReviewWorkingCopy.user_id == user_id)
    return session.scalar(query.with_for_update() if lock else query)


def add(session, **values):
    row = ReviewWorkingCopy(**values)
    session.add(row)
    session.flush()
    return row


def remove(session, *, run_id, user_id, version=None):
    statement = delete(ReviewWorkingCopy).where(ReviewWorkingCopy.interpretation_run_id == run_id, ReviewWorkingCopy.user_id == user_id)
    session.execute(statement if version is None else statement.where(ReviewWorkingCopy.version == version))
