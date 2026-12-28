"""Homerun suggestions: refreshed while untouched, never over a designer's change."""
from copy import deepcopy
from types import SimpleNamespace

from app.ai.floor_plan_interpretation.candidate import FloorPlanInterpretationPayload
from app.routing.homerun_proposals import propose
from tests.test_draft_wiring import candidate


def source():
    raw = candidate().payload.model_dump(mode='json')
    raw['symbols']['items'][0]['observed_label'] = 'Panelboard'
    raw['symbols']['items'][1]['observed_label'] = 'Homerun direct to panelboard'
    raw['observed_routes']['segments'] = []
    raw['observed_routes']['connections'] = []
    raw['observed_routes']['junctions'] = []
    return SimpleNamespace(payload=FloorPlanInterpretationPayload.model_validate(raw))


def reviewed(plan, wires, move=0):
    symbols = [dict(id=s.id, class_name=s.observed_label, disposition='accepted',
                    center=dict(x=s.center.x, y=s.center.y)) for s in plan.payload.symbols.items]
    symbols[0]['center']['y'] += move
    return dict(symbols=symbols, walls=[], observed_wiring=[], generated_wiring=wires)


def test_a_homerun_gets_one_suggested_route_that_ends_at_its_panel_without_claiming_a_connection():
    plan = source()
    panel, mark = plan.payload.symbols.items[:2]
    wires, _ = propose(plan, reviewed(plan, []), [])
    assert len(wires) == 1
    assert wires[0]['source_device_id'] == mark.id and wires[0]['target_id'] == panel.id
    assert wires[0]['points'][-1] == dict(x=panel.center.x, y=panel.center.y)
    assert wires[0]['assignment_state'] == 'unresolved' and wires[0]['disposition'] == 'unresolved'
    assert [a['symbol_id'] for a in wires[0]['device_attachments']] == [mark.id]


def test_an_untouched_suggestion_follows_a_moved_panel_but_a_changed_one_stays():
    plan = source()
    first, _ = propose(plan, reviewed(plan, []), [])
    moved = reviewed(plan, first, move=6)
    again, _ = propose(plan, moved, deepcopy(first))
    assert len(again) == 1 and again[0]['id'] == first[0]['id']
    assert again[0]['points'][-1] == moved['symbols'][0]['center']
    for change in (dict(disposition='rejected'), dict(disposition='corrected'), dict(auto_connect_disabled_endpoints=[2])):
        kept = [dict(deepcopy(first[0]), **change)]
        assert propose(plan, moved, deepcopy(kept))[0] == kept


def test_with_several_panels_only_the_designers_choice_decides_and_a_new_choice_moves_the_route():
    plan = source()
    review = reviewed(plan, [])
    panel, mark = review['symbols'][:2]
    other = dict(id='manual-symbol-0900', class_name='Panelboard', disposition='added',
                 center=dict(x=panel['center']['x'] + 20, y=panel['center']['y']))
    review['symbols'].append(other)
    wires, notes = propose(plan, review, [])
    assert wires == [] and any('several power panels' in note for note in notes)

    mark['homerun_panel_id'] = other['id']
    wires, _ = propose(plan, review, [])
    assert [(w['target_id'], w['points'][-1]) for w in wires] == [(other['id'], other['center'])]

    mark['homerun_panel_id'] = panel['id']
    again, _ = propose(plan, dict(review, generated_wiring=wires), deepcopy(wires))
    assert [(w['id'], w['target_id']) for w in again] == [(wires[0]['id'], panel['id'])]

    # A removed panel is no answer any more: the plan asks again instead of guessing the nearest.
    review['symbols'].append(dict(other, id='manual-symbol-0901'))
    mark['homerun_panel_id'] = 'manual-symbol-0999'
    assert propose(plan, review, [])[0] == []


def test_a_chosen_panel_is_saved_only_when_it_is_set():
    from app.schemas.plan_interpretation import PlanSymbolReview
    row = dict(id='manual-symbol-0001', disposition='added', center=dict(x=1, y=1))
    assert 'homerun_panel_id' not in PlanSymbolReview.model_validate(row).model_dump()
    row['homerun_panel_id'] = 'manual-symbol-0002'
    assert PlanSymbolReview.model_validate(row).model_dump()['homerun_panel_id'] == 'manual-symbol-0002'


def test_every_homerun_gets_its_route_however_many_there_are():
    plan = source()
    review = reviewed(plan, [])
    panel, mark = review['symbols'][:2]
    review['symbols'] = [panel, *(dict(mark, id=f'manual-symbol-{n:04d}', center=dict(x=mark['center']['x'], y=mark['center']['y'] + n)) for n in range(1, 41))]
    wires, notes = propose(plan, review, [], budget_seconds=20)
    assert len({w['source_device_id'] for w in wires}) == 40
    assert {w['target_id'] for w in wires} == {panel['id']}
    assert not any('no time left' in note for note in notes)

    # What does not fit in the time is named, so that no wire goes missing unseen.
    wires, notes = propose(plan, review, [], budget_seconds=-1)
    assert wires == [] and sum('no time left' in note for note in notes) == 40


def test_a_closed_off_homerun_crosses_as_few_walls_as_possible_and_says_so():
    plan = source()
    region = next(r.bounds for r in plan.payload.regions if r.kind == 'plan_region')
    review = reviewed(plan, [])
    panel, mark = review['symbols'][:2]
    x, y, w, h = region.x, region.y, region.width, region.height
    panel['center'], mark['center'] = dict(x=x + w * .1, y=y + h * .1), dict(x=x + w * .9, y=y + h * .9)
    wall = lambda n, a, b: dict(id=f'manual-wall-{n:04d}', disposition='added', start=dict(x=a[0], y=a[1]), end=dict(x=b[0], y=b[1]))
    middle = wall(1, (x + w * .5, y), (x + w * .5, y + h))
    # A second wall stands only in the way of the route along the top.
    short = wall(2, (x + w * .7, y), (x + w * .7, y + h * .5))
    review['walls'] = [middle, short]
    wires, notes = propose(plan, review, [])
    assert [w['source_device_id'] for w in wires] == [mark['id']]
    points = wires[0]['points']
    assert all(a['x'] == b['x'] or a['y'] == b['y'] for a, b in zip(points, points[1:]))
    assert points[1] == dict(x=panel['center']['x'], y=mark['center']['y'])
    assert wires[0]['disposition'] == 'unresolved'
    assert f"{mark['id']}: this homerun crosses 1 wall(s), above the ceiling or under the floor." in notes

    # A way around the walls is still taken first, and nothing is said then.
    review['walls'] = [short]
    wires, notes = propose(plan, review, [])
    assert len(wires) == 1 and not any('crosses' in note for note in notes)

    # Very many walls no longer leave a plan without any wire to the panel.
    review['walls'] = [middle, *(dict(short, id=f'manual-wall-{n:04d}') for n in range(2, 202))]
    wires, notes = propose(plan, review, [])
    assert len(wires) == 1 and any('crosses 1 wall(s)' in note for note in notes)


def test_homeruns_that_use_one_path_stay_separate_circuits_also_when_accepted():
    from app.geometry.wire_network import wire_networks
    plan = source()
    region = next(r.bounds for r in plan.payload.regions if r.kind == 'plan_region')
    review = reviewed(plan, [])
    panel, mark = review['symbols'][:2]
    at = lambda across, down: dict(x=region.x + region.width * across, y=region.y + region.height * down)
    panel['center'], mark['center'] = at(.9, .5), at(.5, .5)
    # The second mark lies behind the first one, so its way passes right through it.
    review['symbols'] = [panel, mark, dict(mark, id='manual-symbol-0900', center=at(.1, .5))]
    wires, _ = propose(plan, review, [])
    assert [len(w['points']) for w in wires] == [2, 2] and wires[0]['points'][-1] == wires[1]['points'][-1]
    assert len(set(wire_networks(wires).values())) == 2
    accepted = [dict(w, disposition='accepted', assignment_state=None,
                     device_attachments=[*w['device_attachments'], dict(symbol_id=panel['id'], point_index=1)]) for w in wires]
    assert len(set(wire_networks(accepted).values())) == 2
    # An accepted way stays as it is, and the next one can follow it.
    again, _ = propose(plan, review, [deepcopy(accepted[0])])
    assert again[0] == accepted[0] and again[1]['points'] == wires[1]['points']


def test_a_suggestion_whose_mark_or_panel_is_gone_goes_too_but_a_decided_route_stays():
    plan = source()
    first, _ = propose(plan, reviewed(plan, []), [])
    for gone in (0, 1):   # the panel, then the mark
        review = reviewed(plan, first)
        review['symbols'][gone]['disposition'] = 'rejected'
        assert propose(plan, review, deepcopy(first))[0] == []
        for decided in ('accepted', 'corrected', 'rejected'):
            kept = [dict(deepcopy(first[0]), disposition=decided)]
            assert propose(plan, review, deepcopy(kept))[0] == kept


def test_a_suggestion_that_starts_at_the_drawn_arrow_of_its_mark_still_follows_the_panel():
    plan = source()
    mark = plan.payload.symbols.items[1]
    tip = dict(x=mark.center.x - 3, y=mark.center.y)
    contact = SimpleNamespace(from_ref='segment:segment-0001', to_ref=f'symbol:{mark.id}', route_node_id='node-1',
                              ambiguity='unambiguous', path_anchor=SimpleNamespace(model_dump=lambda: dict(tip)))
    plan = SimpleNamespace(payload=SimpleNamespace(**{**dict(plan.payload), 'observed_routes': SimpleNamespace(connections=[contact])}))
    arrow = dict(id='segment-0001', disposition='unresolved', points=[dict(x=tip['x'] - 9, y=tip['y']), dict(tip)])
    review = dict(reviewed(plan, []), observed_wiring=[arrow])
    first, _ = propose(plan, review, [])
    assert first[0]['points'][0] == tip and first[0]['junction_attachments'][0]['point_index'] == 0
    moved = dict(reviewed(plan, first, move=6), observed_wiring=[arrow])
    again, _ = propose(plan, moved, deepcopy(first))
    assert again[0]['points'][-1] == moved['symbols'][0]['center']
    assert again[0]['junction_attachments'] == first[0]['junction_attachments']
    # A designer's own wire on that point makes the route the designer's too.
    own = dict(id='manual-wiring-0001', disposition='added', points=[dict(tip), dict(x=tip['x'], y=tip['y'] + 5)],
               junction_attachments=[dict(first[0]['junction_attachments'][0])])
    assert propose(plan, dict(moved, observed_wiring=[arrow, own]), deepcopy(first))[0] == first


def test_older_suggestions_that_are_no_homerun_are_never_taken_away():
    plan = source()
    lamp = plan.payload.symbols.items[2].id if len(plan.payload.symbols.items) > 2 else 'manual-symbol-0800'
    line = dict(id='manual-route-0007', disposition='unresolved', algorithm='astar', source_device_id=lamp, target_id='segment-0001',
                target_kind='visible_trace', points=[dict(x=20, y=20), dict(x=20, y=30)])
    device = dict(line, id='manual-route-0008', source_device_id='manual-symbol-0801', target_id='manual-symbol-0802', target_kind='device')
    # A way from a panel to a device has no known circuit either, but it is another module's.
    panel = dict(device, id='manual-route-0009', source_device_id='manual-symbol-0803', assignment_state='unresolved')
    for symbols in ([], reviewed(plan, [])['symbols']):
        review = dict(reviewed(plan, []), symbols=symbols)
        assert propose(plan, review, deepcopy([line, device, panel]))[0][:3] == [line, device, panel]
