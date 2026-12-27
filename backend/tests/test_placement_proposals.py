"""T6.2: devices the placement rules suggest. Every number in these rules is made up for the tests."""
from types import SimpleNamespace as NS
from uuid import uuid4

import pytest

from app.geometry import placement
from app.schemas.plan_interpretation import PlacementProposalRequest
from app.services import placement_proposals as service, placement_rule_service as rules
from app.services.interpretation_records import PlanInterpretationError
from tests.test_bid_rates_and_placement_rules import _admin, _legend, _rule, rule_table, session  # noqa: F401

RUN = 'a' * 32
KITCHEN = [(100, 100), (500, 100), (500, 400), (100, 400)]   # 4 by 3 m at 100 pixels to a meter
BEDROOM = [(500, 100), (900, 100), (900, 400), (500, 400)]
L_SHAPE = [(0, 0), (400, 0), (400, 100), (100, 100), (100, 400), (0, 400)]


def _walls(outline, half=5):
    return [(a, b, half) for a, b in zip(outline, outline[1:] + outline[:1])]


@pytest.mark.parametrize('outline', [KITCHEN, KITCHEN[::-1], L_SHAPE])
@pytest.mark.parametrize('count', [1, 2, 3, 5, 8, 13])
def test_ceiling_places_are_in_the_room_and_apart(outline, count):
    points = placement.ceiling_points(outline, count)
    assert len(points) == len(set(points)) == count
    assert all(placement.inside(point, outline) for point in points)


def test_one_goes_in_the_middle_and_four_make_two_rows():
    assert placement.ceiling_points(KITCHEN, 1) == [(300, 250)]
    assert placement.ceiling_points(KITCHEN, 4) == [(200, 175), (400, 175), (200, 325), (400, 325)]


@pytest.mark.parametrize('outline', [KITCHEN, KITCHEN[::-1]])
def test_wall_places_keep_to_the_distance_and_out_of_the_doorway(outline):
    door = ((200, 100), (290, 100))
    walls = placement.RoomWalls(outline, _walls(KITCHEN), [(*door, 5)], 10)
    assert walls.length == pytest.approx(1400 - 90)
    places = walls.spaced([], 300)
    assert len(places) == 5 and max(b - a for a, b in zip(places, places[1:])) <= 300
    for x, y in (walls.point(at) for at in places):
        assert placement.inside((x, y), outline)
        assert not (y < 120 and 200 < x < 290)
    assert walls.spaced(places, 300) == []                     # asked again, the plan has them
    assert len(walls.spaced(places[:2] + places[3:], 300)) == 1  # one was removed


def test_a_side_without_a_wall_gets_nothing():
    open_side = placement.RoomWalls(KITCHEN, _walls(KITCHEN)[1:], [], 10)
    assert open_side.length == pytest.approx(1000)
    assert all(open_side.point(at)[1] > 100 for at in open_side.even(20))
    assert placement.RoomWalls(KITCHEN, _walls(BEDROOM)[1:2], [], 10).length == 0


def test_beside_a_door_the_handle_side_comes_first():
    start, end = (200, 100), (290, 100)
    walls = placement.RoomWalls(KITCHEN, _walls(KITCHEN), [(start, end, 5)], 10)
    assert walls.beside((start, end, False), 20) == (310, 105)
    assert walls.beside((start, end, True), 20) == (180, 105)
    assert walls.beside((start, end, True), 150) == (440, 105)   # no wall that far on the handle side
    assert walls.beside((start, end, False), 900) is False
    assert walls.beside(((500, 600), (590, 600), False), 20) is None


@pytest.fixture
def plan(session, monkeypatch):  # noqa: F811
    """One plan with two rooms, asked about the rules a test saves."""
    scale, layout = {'pixels_per_meter': 100}, []
    monkeypatch.setattr(service, '_authorized_run', lambda *a, **k: NS(candidate_run_id=RUN))
    monkeypatch.setattr(service, '_candidate', lambda run: NS(payload=NS(source_plane=NS(width_pixels=1000, height_pixels=500))))
    monkeypatch.setattr(service, '_routing_context', lambda *a: scale)
    monkeypatch.setattr('app.services.plan_material_setup.plan_layout', lambda *a: layout or None)
    admin = _admin(session)

    def save(*made):
        now = rules.current(session)
        return rules.save_version(session, admin, rules.RuleSetWrite(expected_version=now['version'] if now else 0, rules=list(made)))

    def ask(**changed):
        at = lambda p: {'x': p[0], 'y': p[1]}  # noqa: E731
        walls = [(a, b) for outline in (KITCHEN, BEDROOM) for a, b, _ in _walls(outline)]
        payload = dict(
            candidate_run_id=RUN, first_number=7, symbols=[],
            rooms=[dict(id=f'manual-room-{n:04d}', disposition='accepted', name=name, boundary=[at(p) for p in outline])
                   for n, (name, outline) in enumerate((('Kitchen', KITCHEN), ('Bedroom 1', BEDROOM)), 1)],
            walls=[dict(id=f'manual-wall-{n:04d}', disposition='accepted', start=at(a), end=at(b), estimated_thickness_pixels=10)
                   for n, (a, b) in enumerate(walls, 1)],
            openings=[dict(id='manual-opening-0001', disposition='added', kind='door', points=[at((500, 200)), at((500, 290))], swing='start_left')])
        payload.update(changed)
        return service.propose(session, current_user=None, floor_plan_id=1, payload=PlacementProposalRequest(**payload))
    return NS(session=session, save=save, ask=ask, scale=scale, layout=layout)


def _placed(answer):
    """The answer as devices a Designer accepted."""
    return [{key: item[key] for key in ('id', 'center', 'symbol_legend_id')} | {'disposition': 'added'} for item in answer['proposed_symbols']]


def test_proposals_name_their_rule_and_get_free_numbers(plan):
    outlet, light = _legend(plan.session).id, _legend(plan.session, name='Test light').id
    plan.save(_rule('outlets', legend=outlet, count=3, place='walls'),
              _rule('lights', 'confirmed', legend=light, kind='per_area', square_meters=5, place='ceiling', rooms=['KITCH']))
    answer = plan.ask()
    made = answer['proposed_symbols']
    assert [item['count'] for item in answer['rules']] == [6, 3]   # 12 square meters, one for each 5
    assert [item['id'] for item in made] == [f'manual-symbol-{n:04d}' for n in range(7, 16)]
    assert {item['disposition'] for item in made} == {'unresolved'}
    assert made[0]['rule'] == {'version': answer['version'], 'id': 'outlets', 'description': 'Test rule outlets',
                               'source': 'Made up for a test', 'status': 'reference'}
    assert made[-1]['rule']['status'] == 'confirmed' and made[-1]['symbol_legend_id'] == light
    assert all(100 < item['center']['x'] < 500 for item in made[-3:])


def test_what_the_plan_has_counts_and_asking_again_adds_nothing(plan):
    outlet = _legend(plan.session)
    twin = _legend(plan.session)
    twin.name = outlet.name.upper(); plan.session.flush()  # the same device from another drawing's legend
    plan.save(_rule('some', legend=outlet.id, count=3, place='walls'), _rule('far', legend=outlet.id, kind='wall_spacing', meters=2.5),
              _rule('door', legend=_legend(plan.session, name='Test switch').id, kind='beside_door', meters=0.2))
    first = plan.ask()
    assert [item['count'] for item in first['rules']][2] == 2      # the door between two rooms, once in each
    again = plan.ask(symbols=_placed(first))
    assert again['proposed_symbols'] == [] and again['rules'][0]['notes'] == ['The plan already has them.']
    other = [{**item, 'symbol_legend_id': twin.id} if item['symbol_legend_id'] == outlet.id else item for item in _placed(first)]
    assert plan.ask(symbols=other)['proposed_symbols'] == []
    removed = [{**item, 'disposition': 'rejected'} for item in _placed(first)]
    assert len(plan.ask(symbols=removed)['proposed_symbols']) == len(first['proposed_symbols'])


def test_two_kinds_never_land_on_the_same_spot(plan):
    names = ('Test light', 'Test smoke detector', 'Test fan')
    plan.save(*[_rule(f'c{n}', legend=_legend(plan.session, name=name).id, count=1, place='ceiling') for n, name in enumerate(names)],
              *[_rule(f'w{n}', legend=_legend(plan.session, name=name).id, count=2, place='walls') for n, name in enumerate(names)])
    points = [(item['center']['x'], item['center']['y']) for item in plan.ask()['proposed_symbols']]
    assert len(points) == 18
    assert min(placement.distance(a, b) for n, a in enumerate(points) for b in points[:n]) >= 19.9


def test_it_says_why_a_rule_gives_nothing(plan):
    outlet, off = _legend(plan.session, name='Duplex convenience outlet'), _legend(plan.session)
    plan.save(_rule('garage', legend=outlet.id, count=1, place='walls', rooms=['garage', 'workshop']), _rule('off', legend=off.id),
              _rule('area', legend=outlet.id, kind='per_area', square_meters=4, place='ceiling'), _rule('door', legend=outlet.id, kind='beside_door', meters=0.2))
    off.is_active = False; plan.session.flush()
    plan.scale['pixels_per_meter'] = None
    notes = [item['notes'] for item in plan.ask()['rules']]
    assert notes[0] == ['No room on this plan has “garage” or “workshop” in its name.']
    assert notes[1] == ['This device was turned off in the symbol legends.']
    assert notes[2] == notes[3] == ['The plan has no scale yet. Set it, then ask again.']
    plan.scale['pixels_per_meter'] = 100
    suggested = [dict(id='opening-0001', disposition='unresolved', kind='door', points=[{'x': 500, 'y': 200}, {'x': 500, 'y': 290}])]
    waiting = plan.ask(openings=suggested)['rules'][3]
    assert waiting['count'] == 0 and waiting['notes'] == ['Some suggested doors have no answer yet. Answer them, then ask again.']
    assert plan.ask(openings=[])['rules'][3]['notes'] == ['None of these rooms has a door.']
    plan.layout.append('lighting')
    assert plan.ask()['rules'][3]['notes'] == ['This plan shows the lighting layout. This device belongs to the power layout.']


def test_no_rules_no_rooms_and_no_walls_are_refused(plan):
    with pytest.raises(PlanInterpretationError) as none:
        plan.ask()
    assert none.value.code == 'NO_PLACEMENT_RULES'
    plan.save(_rule('some', legend=_legend(plan.session).id))
    for missing in ('rooms', 'walls'):
        with pytest.raises(PlanInterpretationError) as refused:
            plan.ask(**{missing: []})
        assert refused.value.code == 'PLACEMENT_NEEDS_ROOMS'
    with pytest.raises(PlanInterpretationError) as stale:
        plan.ask(candidate_run_id='b' * 32)
    assert stale.value.code == 'STALE_INTERPRETATION_RUN'
    plan.save()
    with pytest.raises(PlanInterpretationError) as emptied:
        plan.ask()
    assert emptied.value.code == 'NO_PLACEMENT_RULES'


def test_one_answer_stays_small_enough_to_check(plan):
    plan.save(_rule('many', legend=_legend(plan.session).id, kind='wall_spacing', meters=0.1), _rule('more', legend=_legend(plan.session).id))
    answer = plan.ask()
    assert len(answer['proposed_symbols']) <= service.MOST
    late = plan.ask(first_number=9999)
    assert [item['id'] for item in late['proposed_symbols']] == ['manual-symbol-9999']


def test_a_new_version_of_the_rules_leaves_earlier_proposals_as_they_were(plan):
    device = _legend(plan.session).id
    plan.save(_rule('some', legend=device, count=1, place='walls'))
    first = plan.ask()['proposed_symbols']
    plan.save(_rule('some', 'confirmed', legend=device, count=2, place='walls') | {'description': 'Changed'})
    from app.schemas.plan_interpretation import PlanProposedSymbol
    sent = PlanProposedSymbol(**first[0] | {'rule': first[0]['rule'] | {'description': 'Made up in the browser', 'status': 'confirmed'}})
    assert service.checked(plan.session, [sent]) == [first[0]]
    for wrong in ({'version': 99}, {'id': 'other'}):
        with pytest.raises(PlanInterpretationError) as unknown:
            service.checked(plan.session, [PlanProposedSymbol(**first[0] | {'rule': first[0]['rule'] | wrong})])
        assert unknown.value.code == 'UNKNOWN_PLACEMENT_RULE'


def test_a_hint_is_a_rule_about_that_device_in_that_room(plan):
    outlet, light = _legend(plan.session), _legend(plan.session, name='Test light')
    twin = _legend(plan.session); twin.name = outlet.name.upper()  # the same device in another legend
    plan.session.flush()

    def hint(legend, room):
        return [rule['id'] for rule in service.hints(plan.session, current_user=None, floor_plan_id=1,
                                                     payload=NS(symbol_legend_id=legend.id, room_name=room))]
    assert hint(outlet, 'Kitchen') == []  # without rules there is nothing to say
    plan.save(_rule('all', legend=outlet.id), _rule('kitchens', legend=outlet.id, count=1, place='walls', rooms=['kitch']), _rule('lights', legend=light.id))
    assert hint(outlet, 'Dirty Kitchen') == hint(twin, 'Dirty Kitchen') == ['all', 'kitchens']
    assert hint(outlet, 'Bedroom') == hint(outlet, None) == ['all']
    assert hint(light, 'Kitchen') == ['lights']
