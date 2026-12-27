"""Auto save of the plan editor: one private working copy per Designer and analysis.

It is the state of the editor, not a review: nothing is counted, routed, shown to others or sent from it. The strict
checks of a review run when the Designer saves the plan, and that removes the copy."""
import json

from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.models import User
from app.repositories import review_working_copy_repository as copies
from app.repositories.floor_plan_interpretation_repository import find_latest_review
from app.services.demo_interpretation_service import DemoInterpretationError, _authorized_run

# A large plan is a few hundred kilobytes.
MAXIMUM_CHARACTERS = 4_000_000


def _saved_version(session, run):
    review = find_latest_review(session, interpretation_run_id=run.id)
    return 0 if review is None else review.revision_number


def read(session, *, current_user: User, floor_plan_id: int, processing_job_id: int):
    """The copy, or nothing. One that was made on an older saved version is left out: it would undo the newer one."""
    try:
        run = _authorized_run(session, current_user=current_user, floor_plan_id=floor_plan_id, write=False, processing_job_id=processing_job_id)
        copy = copies.find(session, run_id=run.id, user_id=current_user.id)
        if copy is None or copy.base_revision_number != _saved_version(session, run):
            return None
        return {'version': copy.version, 'updated_at': copy.updated_at, 'draft': json.loads(copy.draft_json)}
    except SQLAlchemyError:
        session.rollback()
        raise DemoInterpretationError('INTERPRETATION_RETRIEVAL_FAILED') from None


def write(session, *, current_user: User, floor_plan_id: int, payload):
    try:
        run = _authorized_run(session, current_user=current_user, floor_plan_id=floor_plan_id, write=True)
        if payload.candidate_run_id != run.candidate_run_id:
            raise DemoInterpretationError('STALE_INTERPRETATION_RUN')
        if payload.base_revision_number != _saved_version(session, run):
            raise DemoInterpretationError('STALE_REVIEW_REVISION')
        text = json.dumps(payload.draft.model_dump(), separators=(',', ':'), allow_nan=False)
        if len(text) > MAXIMUM_CHARACTERS:
            raise DemoInterpretationError('WORKING_COPY_TOO_LARGE')
        copy = copies.find(session, run_id=run.id, user_id=current_user.id, lock=True)
        current = copy.version if copy is not None and copy.base_revision_number == payload.base_revision_number else 0
        # Another window of the same Designer has newer changes. Neither may silently replace the other.
        if payload.expected_version != current:
            raise DemoInterpretationError('WORKING_COPY_ELSEWHERE')
        if copy is None:
            copy = copies.add(session, interpretation_run_id=run.id, user_id=current_user.id, base_revision_number=payload.base_revision_number, version=1, draft_json=text)
        else:
            copy.base_revision_number, copy.version, copy.draft_json = payload.base_revision_number, copy.version + 1, text
        session.commit()
        return {'version': copy.version, 'updated_at': copy.updated_at}
    except DemoInterpretationError:
        session.rollback()
        raise
    except IntegrityError:
        session.rollback()
        raise DemoInterpretationError('WORKING_COPY_ELSEWHERE') from None
    except (SQLAlchemyError, ValueError):
        session.rollback()
        raise DemoInterpretationError('REVIEW_SAVE_FAILED') from None


def discard(session, *, current_user: User, floor_plan_id: int, processing_job_id: int, version: int):
    """The plan is back at its saved version. A copy that another window made newer stays."""
    try:
        run = _authorized_run(session, current_user=current_user, floor_plan_id=floor_plan_id, write=False, processing_job_id=processing_job_id)
        copies.remove(session, run_id=run.id, user_id=current_user.id, version=version)
        session.commit()
    except SQLAlchemyError:
        session.rollback()
        raise DemoInterpretationError('REVIEW_SAVE_FAILED') from None
