"""T1.4: Admin-only bid rates in shared defaults; versioned placement rule sets."""
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.models import Role, SymbolLegend, User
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


# Every number in these rules is made up for the tests. None is an electrical-code value.
def _rule(rule_id, status='reference', kind='per_room', legend=1, **parameters):
    return {'id': rule_id, 'description': f'Test rule {rule_id}', 'source': 'Made up for a test', 'status': status, 'kind': kind,
            'parameters': {'symbol_legend_id': legend, **(parameters or {'count': 2, 'place': 'walls'})}}


def _legend(db, active=True, name='Test outlet'):
    legend = SymbolLegend(class_id=900_000 + uuid4().int % 90_000, name=f'{name} {uuid4().hex}', is_active=active)
    db.add(legend); db.flush()
    return legend


def _refused(db, admin, version, *made):
    with pytest.raises(HTTPException) as refused:
        rules.save_version(db, admin, rules.RuleSetWrite(expected_version=version, rules=list(made)))
    assert refused.value.status_code == 422
    return refused.value.detail['error']


def test_placement_rules_are_versioned_and_earlier_versions_stay_unchanged(session):
    admin, device = _admin(session), _legend(session).id
    assert rules.current(session) is None
    first = rules.save_version(session, admin, rules.RuleSetWrite(expected_version=0, rules=[_rule('outlets', legend=device)]))
    assert (first['version'], first['active']) == (1, True)
    with pytest.raises(HTTPException) as stale:
        rules.save_version(session, admin, rules.RuleSetWrite(expected_version=0, rules=[]))
    assert stale.value.status_code == 409
    second = rules.save_version(session, admin, rules.RuleSetWrite(expected_version=1, rules=[
        _rule('outlets', 'confirmed', legend=device), _rule('lights', kind='per_area', legend=device, square_meters=7.5, place='ceiling')]))
    assert second['version'] == 2 and len(second['rules']) == 2
    versions = {row.version: row for row in session.scalars(select(PlacementRuleSet))}
    assert versions[1].active_marker is None and versions[1].rules == first['rules']  # unchanged, inactive
    assert versions[2].active_marker is True
    assert [(item['version'], item['rule_count'], item['rules']) for item in rules.overview(session)['versions']] == [(2, 2, None), (1, 1, None)]
    assert rules.version(session, 1)['rules'] == first['rules'] and rules.version(session, 2)['active']
    with pytest.raises(HTTPException) as missing:
        rules.version(session, 3)
    assert missing.value.status_code == 404


def test_each_kind_of_rule_is_stored_with_only_its_own_values(session):
    admin, device = _admin(session), _legend(session).id
    made = [_rule('a', legend=device, count=3, place='ceiling', rooms=[' Test room ']), _rule('b', kind='per_area', legend=device, square_meters=11, place='walls'),
            _rule('c', kind='wall_spacing', legend=device, meters=2.25), _rule('d', kind='beside_door', legend=device, meters=0)]
    stored = rules.save_version(session, admin, rules.RuleSetWrite(expected_version=0, rules=made))['rules']
    assert [rule['parameters'] for rule in stored] == [
        {'symbol_legend_id': device, 'rooms': ['Test room'], 'count': 3, 'place': 'ceiling'},
        {'symbol_legend_id': device, 'rooms': [], 'square_meters': 11, 'place': 'walls'},
        {'symbol_legend_id': device, 'rooms': [], 'meters': 2.25}, {'symbol_legend_id': device, 'rooms': [], 'meters': 0}]


@pytest.mark.parametrize('kind,values,field,words', [
    ('per_room', {'count': 0, 'place': 'walls'}, 'count', 'whole number of devices from 1 to 50'),
    ('per_room', {'count': 1.5, 'place': 'walls'}, 'count', 'whole number'),
    ('per_room', {'count': 2, 'place': 'roof'}, 'place', 'ceiling or the walls'),
    ('per_room', {'place': 'walls'}, 'count', 'whole number'),
    ('per_area', {'square_meters': 0, 'place': 'walls'}, 'square_meters', 'from 0.5 to 10000'),
    ('per_area', {'square_meters': float('nan'), 'place': 'walls'}, 'square_meters', 'from 0.5 to 10000'),
    ('wall_spacing', {'meters': 0}, 'meters', 'from 0.1 to 100'),
    ('wall_spacing', {'meters': '2'}, 'meters', 'from 0.1 to 100'),
    ('beside_door', {'meters': -1}, 'meters', 'from 0 to 10'),
    ('beside_door', {'meters': 1, 'count': 2}, 'count', 'whole number'),
    ('wall_spacing', {'meters': 1, 'watts': 5}, 'watts', 'does not belong to this kind of rule'),
    ('wall_spacing', {'meters': 1, 'rooms': ['']}, 'rooms', 'room name'),
])
def test_a_bad_rule_gets_a_message_that_names_it(session, kind, values, field, words):
    admin, device = _admin(session), _legend(session).id
    error = _refused(session, admin, 0, _rule('good', legend=device), _rule('bad', kind=kind, legend=device, **values))
    assert error['code'] == 'INVALID_PLACEMENT_RULE'
    assert (error['details']['rule_id'], error['details']['field']) == ('bad', field)
    assert words in error['message'] and 'Test rule bad' in error['message']
    assert rules.current(session) is None  # nothing was saved, the good rule neither


def test_a_rule_needs_a_device_in_use_but_a_saved_one_never_blocks_other_changes(session):
    admin, device, off = _admin(session), _legend(session), _legend(session, active=False)
    line = _legend(session, name='Raceway conduit concealed in ceiling [pdf-test]')
    for wrong in (off.id, line.id, 9_999_999_999):
        assert _refused(session, admin, 0, _rule('x', legend=wrong))['details']['field'] == 'symbol_legend_id'
    rules.save_version(session, admin, rules.RuleSetWrite(expected_version=0, rules=[_rule('old', legend=device.id)]))
    device.is_active = False
    other = _legend(session); session.flush()
    kept = rules.save_version(session, admin, rules.RuleSetWrite(expected_version=1, rules=[_rule('old', legend=device.id), _rule('new', legend=other.id)]))
    assert [rule['id'] for rule in kept['rules']] == ['old', 'new']
    assert _refused(session, admin, 2, _rule('old', 'confirmed', legend=device.id))['details']['rule_id'] == 'old'


def test_rule_ids_must_be_unique_and_rules_name_a_source():
    with pytest.raises(ValidationError):
        rules.RuleSetWrite(expected_version=0, rules=[_rule('same'), _rule('same')])
    for missing in ('source', 'description', 'kind', 'status', 'parameters'):
        with pytest.raises(ValidationError):
            rules.RuleSetWrite(expected_version=0, rules=[{key: value for key, value in _rule('x').items() if key != missing}])


def test_only_admin_reaches_placement_rules_and_bid_rates(context):
    from app.api.dependencies import get_current_user
    client, _, _, _, _, app, designer, admin = context
    app.dependency_overrides[get_current_user] = lambda: designer
    origin = {'Origin': 'http://localhost:5173'}
    assert client.get('/api/admin/placement-rules').status_code == 403
    assert client.get('/api/admin/placement-rules/1').status_code == 403
    assert client.post('/api/admin/placement-rules', json={'expected_version': 0, 'rules': []}, headers=origin).status_code == 403
    assert client.put('/api/admin/application-defaults', json={'expected_revision': 0, 'markup_percent': '5'},
                      headers={'Origin': 'http://localhost:5173'}).status_code == 403
    assert client.get('/api/application-defaults').json()['settings']['markup_percent'] is None
    app.dependency_overrides[get_current_user] = lambda: admin
    assert client.get('/api/admin/placement-rules').status_code == 200
    assert client.get('/api/admin/placement-rules/999999').status_code == 404
    bad = client.post('/api/admin/placement-rules', headers=origin, json={
        'expected_version': 0, 'rules': [_rule('bad', count=0, place='walls')]})
    assert bad.status_code == 422 and bad.json()['detail']['error']['code'] == 'INVALID_PLACEMENT_RULE'
