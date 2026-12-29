"""Homeruns that run together share a conduit only when VED's own numbers say that their wires fit."""
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.geometry.path_lengths import common_tail_length
from app.services.approved_bom_publication import CAPTURED_FIELDS, summary as approved_summary
from app.services.bom_display import grouped_rows
from app.services.bom_service import planning_context
from app.services.draft_takeoff import document_takeoff
from app.services.shared_conduits import fill_table, rules_to_keep, share_conduits
from app.services.wiring_bom_components import apply_conductor_quantity
from app.services.wiring_material_pairing import MaterialPair, purchase_quantities

# Made-up products, prices and numbers. They are not VED prices or electrical rules.
WIRE = dict(id=1, code='T-W', name='THHN test wire', category='WIRE', unit='meter', unit_price=Decimal(10), currency='PHP', price_revision_id=11)
SMALL = dict(id=2, code='T-S', name='EMT tube 1/2", per length', category='CONDUIT - EMT', unit='length', unit_price=Decimal(50), currency='PHP', price_revision_id=12)
BIG = dict(id=3, code='T-B', name='EMT tube 3/4", per length', category='CONDUIT - EMT', unit='length', unit_price=Decimal(80), currency='PHP', price_revision_id=13)
OTHER = dict(id=4, code='T-O', name='PVC pipe 3/4", per length', category='CONDUIT - PVC', unit='length', unit_price=Decimal(1), currency='PHP', price_revision_id=14)
CATALOG = [WIRE, SMALL, BIG, OTHER]
PANEL, SCALE = dict(x=0, y=0), 10


def pair(*limits):
    return MaterialPair(wire_material_id=1, conduit_material_id=2, conduit_options=[2, 3, 4], specification='Test',
        conduit_fill=[dict(nominal_inches=size, max_wires=wires) for size, wires in limits]).model_dump()


def plan(**ways):
    """Accepted homeruns, each from its mark to the panel, in metres."""
    symbols = [dict(id='panel', class_name='Panelboard', class_id='p', center=PANEL, disposition='accepted', mounting_height_meters=1.5, mounting_height_source='designer')]
    wires = []
    for name, (points, more) in ways.items():
        points = [dict(x=x*SCALE, y=y*SCALE) for x, y in points]
        symbols.append(dict(id=f'mark-{name}', class_name='Homerun direct to panelboard', class_id='h', center=points[0], disposition='accepted'))
        wires.append(dict(dict(id=name, disposition='accepted', points=points, completeness='partial', installation_method='concealed_in_ceiling',
            algorithm='astar', source_device_id=f'mark-{name}', target_id='panel', target_kind='device',
            device_attachments=[dict(symbol_id=f'mark-{name}', point_index=0), dict(symbol_id='panel', point_index=len(points)-1)]), **more))
    return dict(symbols=symbols, observed_wiring=[], generated_wiring=wires)


def bill(document, rule, table=None, wire_id=1):
    rows = []
    for row in document_takeoff(document, scale=SCALE, service_height_above_floor=3, automatic_heights=True):
        if row['kind'] != 'path':
            continue
        for kind, product, each in (('conduit', SMALL, 3), ('wire', WIRE, 1)):
            price = product['unit_price']/each
            rows.append(dict(row, material_kind=kind, material_id=product['id'], material_name=product['name'], floor_id=1, floor_plan_id=5,
                conductor_count=3, purchase_meters_per_unit=each, unit_price=price, currency='PHP', line_total=row['quantity']*price, pricing_state='priced', price_source='catalog'))
    for row in rows:
        apply_conductor_quantity(row)
    for row in rows:
        row.update({'material_id': wire_id} if row['material_kind'] == 'wire' else {})
    rows, said = share_conduits(rows, [rule], lambda _: CATALOG, lambda _: fill_table([rule]) if table is None else table)
    purchase_quantities(rows, CATALOG, {})
    assert not any('homerun' in row for row in rows)
    return rows, said


def conduits(rows):
    return sorted((row['material_id'], float(row['measured_meters']), tuple(row['path_ids'])) for row in rows if row['material_kind'] == 'conduit')


# A runs 6 m, turns, and runs 3 m to the panel. B joins it 1 m after the turn. Down to the panel is 1.5 m.
A, B = [(6, 3), (0, 3), (0, 0)], [(4, 2), (0, 2), (0, 0)]
WORKED = dict(a=(A, {}), b=([(0, 2), (0, 0)], {}))


def test_the_common_way_is_measured_back_from_the_panel():
    way = lambda *points: [dict(x=x, y=y) for x, y in points]
    assert common_tail_length(way((6, 3), (0, 3), (0, 0)), way((4, 2), (0, 2), (0, 0))) == 2
    assert common_tail_length(way((6, 3), (0, 3), (0, 0)), way((9, 3), (2, 3), (0, 3), (0, 0))) == 9
    assert common_tail_length(way((6, 0), (0, 0)), way((-6, 0), (0, 0))) == 0  # From two sides of the panel.
    assert common_tail_length(way((6, 0), (0, 0)), way((6, 1), (0, 1))) == 0  # To two panels.


def test_a_bigger_conduit_carries_both_homeruns_and_is_counted_once():
    rows, said = bill(plan(**WORKED), pair((.5, 3), (.75, 6)))
    assert conduits(rows) == [(2, 7.0, ('a',)), (3, 3.5, ('a', 'b'))]
    assert sum(row['line_total'] for row in rows if row['material_kind'] == 'conduit') == 3*50+2*80
    # The wires and the circuits stay as they were: each homerun with its own wires down to the panel.
    assert sorted((row['path_ids'][0], float(row['quantity'])) for row in rows if row['material_kind'] == 'wire') == [('a', 31.5), ('b', 10.5)]
    assert said == [dict(floor_plan_id=5, shared=True, estimated=False, path_ids=['a', 'b'], conduits=[dict(material_id=3, nominal_inches=.75, wires=6, meters=3.5)])]
    assert [(group['name'], [part['material_kind'] for part in group['components']]) for group in grouped_rows(rows) if len(group['members']) == 2] == [('Shared conduit — Ceiling', ['conduit'])]


def test_the_same_size_is_kept_when_all_the_wires_fit():
    rows, _ = bill(plan(**WORKED), pair((.5, 6)))
    assert conduits(rows) == [(2, 3.5, ('a', 'b')), (2, 7.0, ('a',))]


@pytest.mark.parametrize('limits, reason', [([], 'no_number'), ([(.5, 3), (.75, 5)], 'too_many')])
def test_without_a_number_that_fits_every_homerun_keeps_its_own_conduit(limits, reason):
    rows, said = bill(plan(**WORKED), pair(*limits))
    assert conduits(rows) == [(2, 3.5, ('b',)), (2, 10.5, ('a',))]
    assert [(entry['path_ids'], entry['shared'], entry['reason']) for entry in said] == [(['a'], False, reason), (['b'], False, reason)]


@pytest.mark.parametrize('limits, shared', [([(.5, 6)], True), ([(.5, 3)], False)])
def test_a_number_that_nobody_checked_is_called_an_estimate(limits, shared):
    rows, said = bill(plan(**WORKED), dict(pair(*limits), assumed=True))
    assert {(entry['shared'], entry['estimated']) for entry in said} == {(shared, True)}
    assert any(row.get('conduit_fill_estimated') for row in rows) is shared
    rows, said = bill(plan(**WORKED), pair(*limits))
    assert not any(entry['estimated'] for entry in said) and not any(row.get('conduit_fill_estimated') for row in rows)
    # Without a number nothing was estimated.
    assert not any(entry['estimated'] for entry in bill(plan(**WORKED), dict(pair(), assumed=True))[1])


def test_a_download_says_that_the_wire_count_is_an_estimate():
    said = lambda estimated: [note[0] for note in planning_context(dict(planning=dict(calculated_at='now', homerun_conduits=[dict(shared=True, estimated=estimated)])))[1]]
    assert said(True) == ['SHARED CONDUITS', 'ESTIMATED WIRE COUNT'] and said(False) == ['SHARED CONDUITS']


def test_an_approved_list_says_it_only_when_it_is_so():
    row = dict(kind='path', material_kind='conduit', material_name='Tube', unit='length', quantity=1, unit_price=5, currency='PHP', line_total=5)
    assert approved_summary([dict(row, conduit_fill_estimated=True)])['conduit_fill_estimated'] is True
    assert 'conduit_fill_estimated' not in approved_summary([row]) and 'conduit_fill_estimated' in CAPTURED_FIELDS


def test_without_a_chosen_wire_there_is_no_number_to_look_up():
    rows, said = bill(plan(**WORKED), pair((.5, 6)), wire_id=None)
    assert conduits(rows) == [(2, 3.5, ('b',)), (2, 10.5, ('a',))] and {entry['reason'] for entry in said} == {'no_wire'}


def test_a_designer_can_keep_a_homerun_apart():
    rows, said = bill(plan(a=(A, {}), b=(B, dict(conduit_separate=True))), pair((.5, 3), (.75, 6)))
    assert conduits(rows) == [(2, 7.5, ('b',)), (2, 10.5, ('a',))] and said == []


def test_a_third_homerun_that_does_not_fit_any_more_keeps_its_own_conduit():
    third = [(-4, 1), (0, 1), (0, 0)]
    rows, said = bill(plan(a=(A, {}), b=(B, {}), c=(third, {})), pair((.5, 3), (.75, 6)))
    assert conduits(rows) == [(2, 4.0, ('b',)), (2, 6.5, ('c',)), (2, 7.0, ('a',)), (3, 3.5, ('a', 'b'))]
    assert [(entry['path_ids'], entry['shared']) for entry in said] == [(['a', 'b'], True), (['c'], False)]


def test_the_conduit_grows_where_another_homerun_joins():
    bigger = dict(BIG, id=5, name='EMT tube 1", per length', unit_price=Decimal(100))
    CATALOG.append(bigger)
    try:
        rule = dict(pair((.5, 3), (.75, 6), (1, 9)), conduit_options=[2, 3, 5])
        rows, said = bill(plan(a=(A, {}), b=(B, {}), c=([(-4, 1), (0, 1), (0, 0)], {})), rule)
    finally:
        CATALOG.remove(bigger)
    assert conduits(rows) == [(2, 4.0, ('b',)), (2, 4.0, ('c',)), (2, 7.0, ('a',)), (3, 1.0, ('a', 'b')), (5, 2.5, ('a', 'b', 'c'))]
    assert [entry['path_ids'] for entry in said] == [['a', 'b', 'c']]


def test_only_a_conduit_that_ved_allows_for_the_wire_and_of_the_same_kind_is_taken():
    rule = dict(pair((.5, 3), (.75, 6)), conduit_options=[2, 4])
    assert conduits(bill(plan(**WORKED), rule)[0]) == [(2, 3.5, ('b',)), (2, 10.5, ('a',))]


def test_a_saved_plan_uses_the_numbers_it_was_saved_with():
    rule, document = pair((.5, 3), (.75, 6)), plan(**WORKED)
    assert rules_to_keep(document, [rule]) == {'1': rule['conduit_fill']}
    assert rules_to_keep(plan(a=(A, dict(disposition='unresolved'))), [rule]) == {}
    rows, _ = bill(document, rule, table={})  # Saved before VED filled in the table.
    assert conduits(rows) == [(2, 3.5, ('b',)), (2, 10.5, ('a',))]


def test_the_table_refuses_numbers_that_cannot_be_right():
    assert pair()['conduit_fill'] == [] and [limit['nominal_inches'] for limit in pair((1, 9), (.5, 3))['conduit_fill']] == [.5, 1]
    for limits in ([(.5, 3), (.5, 4)], [(.5, 6), (.75, 3)], [(.5, 0)]):
        with pytest.raises(ValidationError):
            pair(*limits)
