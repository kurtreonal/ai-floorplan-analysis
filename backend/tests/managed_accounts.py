"""Test helpers that give fixture users the managed sign-in account they now need.

Since the managed-account sign-in model, ``resolve_current_user`` rejects any
non-ADMIN user that has no ``local_credentials`` row, so a forged ``ved_session``
cookie for a bare Designer/Client ``User`` fixture yields 401. These helpers
provision that row for fixtures; they never change product authentication code.
Tests that prove unmanaged legacy users are rejected simply do not call them.
"""

from uuid import uuid4

from sqlalchemy import delete

from app.models.account_security import AdminActivity
from app.models.client_workflow import LocalCredential

# Fixture credentials are never used to sign in; the value only has to be a
# non-empty string that ``verify_password`` will reject.
UNUSABLE_TEST_PASSWORD_HASH = "test-fixture-not-a-password-hash"


def managed_account(session, user, username=None):
    """Add (and flush) a LocalCredential for ``user`` and return it."""
    if user.id is None:
        session.flush()
    credential = LocalCredential(
        user_id=user.id,
        username=username or f"fixture-{user.id}-{uuid4().hex[:12]}",
        password_hash=UNUSABLE_TEST_PASSWORD_HASH,
    )
    session.add(credential)
    session.flush()
    return credential


def managed_accounts(session, *users):
    """Provision managed accounts for several fixture users."""
    return [managed_account(session, user) for user in users]


def delete_managed_accounts(session, user_ids):
    """Remove fixture credentials before committed fixture users are deleted."""
    user_ids = tuple(user_id for user_id in user_ids if user_id is not None)
    if user_ids:
        session.execute(delete(LocalCredential).where(LocalCredential.user_id.in_(user_ids)))


def delete_fixture_activity(session, user_ids):
    """Remove activity-log rows that authenticated fixture users caused."""
    user_ids = tuple(user_id for user_id in user_ids if user_id is not None)
    if user_ids:
        session.execute(delete(AdminActivity).where(AdminActivity.actor_id.in_(user_ids)))
