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
