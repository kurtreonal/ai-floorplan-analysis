"""Saving one settings form must not reset settings owned by another form."""
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.models import Role, User
from app.services.application_defaults_service import DefaultsWrite, mounting_defaults, opening_defaults, retrieve, save, saved_mounting_defaults


def test_partial_save_keeps_fields_the_form_did_not_send(monkeypatch):
    engine = get_engine()
    assert engine.url.database == 'ved_electrical_verify'
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode='create_savepoint')
    monkeypatch.setattr('app.services.activity_log.record', lambda *a, **k: None)
    try:
        ADMIN = User(oauth_provider='test', oauth_subject=uuid4().hex,
                     role=session.scalar(select(Role).where(Role.name == 'ADMIN')))
        session.add(ADMIN); session.flush()
        first = save(session, ADMIN, DefaultsWrite(expected_revision=retrieve(session)['revision'],
                                                   ceiling_height_meters=4.5, planning_conductor_count=2,
                                                   paper_size='A3', show_wiring=False))
        # A second form sends only the mounting heights.
        second = save(session, ADMIN, DefaultsWrite(expected_revision=first['revision'],
                                                    outlet_center_height_meters=0.4))
        settings = second['settings']
        assert settings['outlet_center_height_meters'] == 0.4
        assert settings['panel_center_height_meters'] == 1.8
        changed = save(session, ADMIN, DefaultsWrite(expected_revision=second['revision'], panel_center_height_meters=1.6))
        assert (mounting_defaults(session)['panel'], 'panel' in saved_mounting_defaults(session)) == (1.6, False)
        second = dict(second, revision=changed['revision'])
        assert (settings['ceiling_height_meters'], settings['planning_conductor_count'],
                settings['paper_size'], settings['show_wiring']) == (4.5, 2, 'A3', False)
        # The usual size of doors and windows is kept the same way, and a window can't be upside down.
        third = save(session, ADMIN, DefaultsWrite(expected_revision=second['revision'], door_width_meters=0.8))
        assert opening_defaults(session)['door_width_meters'] == third['settings']['door_width_meters'] == 0.8
        with pytest.raises(ValueError, match='above its bottom'):
            save(session, ADMIN, DefaultsWrite(expected_revision=third['revision'], window_sill_height_meters=2.5))
    finally:
        session.close()
        transaction.rollback()
        connection.close()
