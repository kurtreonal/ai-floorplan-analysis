"""T1.4: Admin-only bid rates in shared defaults; versioned placement rule sets."""
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.models import Role, User
from app.models.placement_rule_set import PlacementRuleSet
from app.services import placement_rule_service as rules
from app.services.application_defaults_service import DefaultsWrite, for_role, retrieve, save
from tests.test_routing_api import context  # noqa: F401  (shared isolated-DB fixture)


@pytest.fixture(scope='module', autouse=True)
def rule_table():
    # Own connection, before any test transaction opens: MySQL DDL commits implicitly.
    engine = get_engine()
    assert engine.url.database == 'ved_electrical_verify'
    PlacementRuleSet.__table__.create(engine, checkfirst=True)


@pytest.fixture
def session(monkeypatch):
    connection = get_engine().connect()
    transaction = connection.begin()
    db = Session(bind=connection, join_transaction_mode='create_savepoint')
    monkeypatch.setattr('app.services.activity_log.record', lambda *a, **k: None)
    try:
        yield db
    finally:
        db.close(); transaction.rollback(); connection.close()


def _admin(db):
    user = User(oauth_provider='test', oauth_subject=uuid4().hex, role=db.scalar(select(Role).where(Role.name == 'ADMIN')))
    db.add(user); db.flush()
    return user


def test_bid_rates_save_alongside_other_defaults_and_stay_admin_only(session):
    admin = _admin(session)
    first = save(session, admin, DefaultsWrite(expected_revision=retrieve(session)['revision'], ceiling_height_meters=3.5))
    second = save(session, admin, DefaultsWrite(expected_revision=first['revision'], labor_rate_per_square_meter='450.50',
                                                extra_charge_percent='5', markup_percent='12.5'))
    settings = second['settings']
    assert settings['ceiling_height_meters'] == 3.5  # saving the rates kept the other field
    assert (settings['labor_rate_per_square_meter'], settings['extra_charge_percent'], settings['markup_percent']) == (
        Decimal('450.50'), Decimal('5'), Decimal('12.5'))
    designer_view = for_role(second, 'DESIGNER')['settings']
    assert [designer_view[key] for key in ('labor_rate_per_square_meter', 'extra_charge_percent', 'markup_percent')] == [None] * 3
    assert designer_view['ceiling_height_meters'] == 3.5
    with pytest.raises(ValueError):  # stale revision -> the route answers 409
        save(session, admin, DefaultsWrite(expected_revision=first['revision'], markup_percent='1'))


def test_bid_rates_have_no_hard_coded_values_and_are_bounded():
    blank = DefaultsWrite(expected_revision=0)
    assert (blank.labor_rate_per_square_meter, blank.extra_charge_percent, blank.markup_percent) == (None, None, None)
    for bad in ({'extra_charge_percent': '101'}, {'markup_percent': '-1'}, {'labor_rate_per_square_meter': '1.005'}):
        with pytest.raises(ValidationError):
            DefaultsWrite(expected_revision=0, **bad)


def _rule(rule_id, status='reference'):
    return {'id': rule_id, 'description': 'At least one outlet per wall', 'source': 'PEC reference (to confirm)', 'status': status}


def test_placement_rules_are_versioned_and_earlier_versions_stay_unchanged(session):
    admin = _admin(session)
    assert rules.current(session) is None
    first = rules.save_version(session, admin, rules.RuleSetWrite(expected_version=0, rules=[_rule('outlet-per-wall')]))
    assert (first['version'], first['active']) == (1, True)
    with pytest.raises(HTTPException) as stale:
        rules.save_version(session, admin, rules.RuleSetWrite(expected_version=0, rules=[]))
    assert stale.value.status_code == 409
    second = rules.save_version(session, admin, rules.RuleSetWrite(expected_version=1, rules=[_rule('outlet-per-wall', 'confirmed'), _rule('light-per-room')]))
    assert second['version'] == 2 and len(second['rules']) == 2
    versions = {row.version: row for row in session.scalars(select(PlacementRuleSet))}
    assert versions[1].active_marker is None and versions[1].rules == first['rules']  # unchanged, inactive
    assert versions[2].active_marker is True
    assert [item['version'] for item in rules.overview(session)['versions']] == [2, 1]


def test_rule_ids_must_be_unique_and_rules_name_a_source():
    with pytest.raises(ValidationError):
        rules.RuleSetWrite(expected_version=0, rules=[_rule('same'), _rule('same')])
    with pytest.raises(ValidationError):
        rules.RuleSetWrite(expected_version=0, rules=[{'id': 'x', 'description': 'd', 'status': 'reference'}])


def test_only_admin_reaches_placement_rules_and_bid_rates(context):
    from app.api.dependencies import get_current_user
    client, _, _, _, _, app, designer, admin = context
    app.dependency_overrides[get_current_user] = lambda: designer
    assert client.get('/api/admin/placement-rules').status_code == 403
    assert client.put('/api/admin/application-defaults', json={'expected_revision': 0, 'markup_percent': '5'},
                      headers={'Origin': 'http://localhost:5173'}).status_code == 403
    assert client.get('/api/application-defaults').json()['settings']['markup_percent'] is None
    app.dependency_overrides[get_current_user] = lambda: admin
    assert client.get('/api/admin/placement-rules').status_code == 200
