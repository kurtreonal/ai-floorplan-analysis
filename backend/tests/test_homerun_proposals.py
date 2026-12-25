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
    from app.schemas.demo_interpretation import DemoSymbolReview
    row = dict(id='manual-symbol-0001', disposition='added', center=dict(x=1, y=1))
    assert 'homerun_panel_id' not in DemoSymbolReview.model_validate(row).model_dump()
    row['homerun_panel_id'] = 'manual-symbol-0002'
    assert DemoSymbolReview.model_validate(row).model_dump()['homerun_panel_id'] == 'manual-symbol-0002'
