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


def test_with_several_panels_the_shortest_way_is_a_guess_and_the_designers_choice_decides():
    plan = source()
    review = reviewed(plan, [])
    panel, mark = review['symbols'][:2]
    other = dict(id='manual-symbol-0900', class_name='Panelboard', disposition='added',
                 center=dict(x=panel['center']['x'] + 20, y=panel['center']['y']))
    review['symbols'].append(other)
    guess, _ = propose(plan, review, [])
    lengths = {}
    for one in (panel, other):
        mark['homerun_panel_id'] = one['id']
        [way], _ = propose(plan, review, [])
        assert 'panel_guess' not in way
        lengths[one['id']] = sum(abs(a['x'] - b['x']) + abs(a['y'] - b['y']) for a, b in zip(way['points'], way['points'][1:]))
    assert lengths[panel['id']] != lengths[other['id']]
    assert [(w['target_id'], w['panel_guess'], w['disposition']) for w in guess] == [(min(lengths, key=lengths.get), True, 'unresolved')]

    mark['homerun_panel_id'] = other['id']
    wires, _ = propose(plan, review, [])
    assert [(w['target_id'], w['points'][-1]) for w in wires] == [(other['id'], other['center'])]

    mark['homerun_panel_id'] = panel['id']
    again, _ = propose(plan, dict(review, generated_wiring=wires), deepcopy(wires))
    assert [(w['id'], w['target_id']) for w in again] == [(wires[0]['id'], panel['id'])]

    # A removed panel is no answer any more: the plan guesses again, and says so.
    review['symbols'].append(dict(other, id='manual-symbol-0901'))
    mark['homerun_panel_id'] = 'manual-symbol-0999'
    [again], _ = propose(plan, dict(review, generated_wiring=again), deepcopy(again))
    assert again['panel_guess'] and again['id'] == wires[0]['id']


def test_a_name_written_on_the_mark_comes_before_the_shortest_way():
    plan = source()
    review = reviewed(plan, [])
    panel, mark = review['symbols'][:2]
    center = mark['center']
    near = dict(id='manual-symbol-0900', class_name='Panelboard', disposition='added', panel_name='PP', center=dict(x=center['x'] + 9, y=center['y']))
    review['symbols'].append(near)
    [wire], _ = propose(plan, review, [])
    assert wire['target_id'] == near['id']
    mark['class_name'], panel['panel_name'] = 'Homerun to LP', 'LP'
    [wire], _ = propose(plan, review, [])
    assert wire['target_id'] == panel['id'] and wire['panel_guess']
    panel['panel_name'] = 'DP'
    wires, notes = propose(plan, review, [])
    assert wires == [] and any('written panel identity' in note for note in notes)


def test_two_drawings_on_one_sheet_each_use_their_own_panel_without_a_guess():
    raw = source().payload.model_dump(mode='json')
    region = next(r for r in raw['regions'] if r['kind'] == 'plan_region')
    left, top, width, height = (region['bounds'][key] for key in ('x', 'y', 'width', 'height'))
    region['bounds']['width'] = width / 2
    raw['regions'].append(dict(deepcopy(region), id='region-0900', bounds=dict(x=left + width / 2, y=top, width=width / 2, height=height)))
    plan = SimpleNamespace(payload=SimpleNamespace(**{**source().payload.__dict__,
        'regions': tuple(SimpleNamespace(kind=r['kind'], bounds=SimpleNamespace(**r['bounds'])) for r in raw['regions'])}))
    at = lambda across, down: dict(x=left + width * across, y=top + height * down)
    device = lambda number, name, place: dict(id=f'manual-symbol-{number:04d}', class_name=name, disposition='added', center=place)
    symbols = [device(901, 'Panelboard', at(.1, .2)), device(902, 'Homerun direct to panelboard', at(.4, .8)),
               device(903, 'Panelboard', at(.9, .2)), device(904, 'Homerun direct to panelboard', at(.6, .8))]
    review = dict(symbols=symbols, walls=[], rooms=[], observed_wiring=[], generated_wiring=[])
    wires, _ = propose(plan, review, [])
    assert [(w['source_device_id'][-3:], w['target_id'][-3:], w.get('panel_guess')) for w in wires] == [('902', '901', None), ('904', '903', None)]
    # The second drawing has no panel left. Its homerun does not go to the one of the first.
    wires, notes = propose(plan, dict(review, symbols=[s for s in symbols if s['id'] != 'manual-symbol-0903']), [])
    assert [w['source_device_id'][-3:] for w in wires] == ['902']
    assert any(note.startswith('manual-symbol-0904: select a plan containing') for note in notes)


def test_a_guess_is_never_counted_and_stops_being_one_when_it_is_accepted():
    from app.schemas.plan_interpretation import PlanGeneratedWiringReview
    from app.services.connection_estimates import apply_connection_estimates
    wire = dict(id='manual-route-0001', disposition='corrected', algorithm='astar', source_device_id='manual-symbol-0002',
                target_id='manual-symbol-0001', target_kind='device', assignment_state='unresolved', panel_guess=True,
                points=[dict(x=1, y=1), dict(x=9, y=1)], completeness='partial')
    counted = lambda **change: apply_connection_estimates(dict(symbols=[], observed_wiring=[], generated_wiring=[dict(wire, **change)]),
                                                          ceiling_height=3, panel_height=1.8)['generated_wiring'][0].get('assignment_state') is None
    assert not counted() and counted(panel_guess=False)
    assert PlanGeneratedWiringReview.model_validate(wire).model_dump()['panel_guess'] is True
    for change in (dict(assignment_state=None, disposition='accepted'), dict(panel_guess=False)):
        assert 'panel_guess' not in PlanGeneratedWiringReview.model_validate(dict(wire, **change)).model_dump()


def test_thirty_homeruns_and_four_panels_are_quick_and_always_the_same():
    plan = source()
    review = reviewed(plan, [])
    bounds = next(r.bounds for r in plan.payload.regions if r.kind == 'plan_region')
    at = lambda across, down: dict(x=round(bounds.x + bounds.width * across, 2), y=round(bounds.y + bounds.height * down, 2))
    review['symbols'] = [dict(id=f'manual-symbol-{800 + n:04d}', class_name='Panelboard', disposition='added', center=at(*place))
                         for n, place in enumerate([(.05, .05), (.95, .05), (.05, .95), (.95, .95)])]
    review['symbols'] += [dict(id=f'manual-symbol-{900 + n:04d}', class_name='Homerun', disposition='added', center=at(.13 + n % 6 * .15, .13 + n // 6 * .18))
                          for n in range(30)]
    first, _ = propose(plan, review, [])
    assert len(first) == 30 and all(w['panel_guess'] for w in first) and len({w['target_id'] for w in first}) == 4
    assert propose(plan, review, [])[0] == first


def test_a_chosen_panel_is_saved_only_when_it_is_set():
    from app.schemas.plan_interpretation import PlanSymbolReview
    row = dict(id='manual-symbol-0001', disposition='added', center=dict(x=1, y=1))
    assert 'homerun_panel_id' not in PlanSymbolReview.model_validate(row).model_dump()
    row['homerun_panel_id'] = 'manual-symbol-0002'
    assert PlanSymbolReview.model_validate(row).model_dump()['homerun_panel_id'] == 'manual-symbol-0002'
    assert 'panel_name' not in PlanSymbolReview.model_validate(row).model_dump()
    assert PlanSymbolReview.model_validate(dict(row, panel_name=' LP ')).model_dump()['panel_name'] == 'LP'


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
