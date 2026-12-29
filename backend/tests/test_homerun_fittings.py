"""Fittings of homeruns are counted from the route. The numbers and prices here are made up."""
from copy import deepcopy
import csv
from datetime import datetime
from decimal import Decimal
import html
from io import BytesIO, StringIO
import json
from uuid import uuid4
import zipfile

import pytest
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.geometry.path_lengths import turns_from_end
from app.services.approved_bom_publication import capture_plan, summary
from app.services.automatic_plan_setup import height_context
from app.services.bom_display import cost_summary, grouped_rows
from app.services.bom_export import supplier_rows
from app.services.draft_takeoff import document_takeoff
from app.services.homerun_fittings import add_fittings, as_accepted, difference, style_to_keep
from app.services.shared_conduits import fill_table, share_conduits
from app.services.wiring_bom_components import apply_conductor_quantity
from app.services.wiring_material_pairing import purchase_quantities
from tests.test_shared_conduits import SCALE, WIRE, WORKED, pair, plan


def product(identity, name, price, unit='piece', code='T', category='Conduit fittings'):
    return dict(id=identity, code=f'{code}-{identity}', name=name, category=category, unit=unit,
        unit_price=None if price is None else Decimal(price), currency='PHP', price_revision_id=identity+100)


SMALL, BIG = product(2, 'Test PVC conduit 1/2", (3m/length)', 50, 'length', category='Conduit'), product(3, 'Test PVC conduit 3/4", (3m/length)', 80, 'length', category='Conduit')
PVC = [WIRE, SMALL, BIG, product(10, 'Test PVC 90-degree elbow 20 mm (1/2")', 5), product(11, 'Test PVC 90-degree elbow 25 mm (3/4")', 8),
    product(12, 'Test PVC socket / coupling 20 mm (1/2")', 2), product(13, 'Test PVC socket / coupling 25 mm (3/4")', 3),
    product(14, 'Test PVC male threaded adaptor 20 mm (1/2")', 4), product(15, 'Test PVC male threaded adaptor 25 mm (3/4")', 6),
    product(16, 'Test PVC junction box with cover', 20)]


def bill(document, catalog=PVC, limits=((.5, 3), (.75, 6)), style='set_screw', conduit=None, scale=SCALE):
    conduit, rule, rows = conduit or next(m for m in catalog if m['id'] == 2), pair(*limits), []
    for row in document_takeoff(document, scale=scale, service_height_above_floor=3, automatic_heights=True):
        if row['kind'] != 'path':
            continue
        for kind, chosen, each in (('conduit', conduit, 3), ('wire', WIRE, 1)):
            price = chosen['unit_price']/each
            rows.append(dict(row, material_kind=kind, material_id=chosen['id'], material_name=chosen['name'], floor_id=1, floor_plan_id=5, conductor_count=3,
                purchase_meters_per_unit=each, unit_price=price, currency='PHP', line_total=row['quantity']*price if scale else None, pricing_state='priced', price_source='catalog'))
    for row in rows:
        apply_conductor_quantity(row)
    rows, _ = share_conduits(rows, [rule], lambda _: catalog, lambda _: fill_table([rule]))
    purchase_quantities(rows, catalog, {})
    rows, bends = add_fittings(rows, lambda _: catalog, lambda _: style)
    assert not any('fitting_parts' in row for row in rows)
    return rows, bends


def fittings(rows):
    return {row['material_name'] or row['name']: (int(row['quantity']), row['line_total']) for row in rows if row['kind'] == 'fitting'}


def total(rows):
    return sum(row['line_total'] for row in rows if row['line_total'] is not None)


def test_the_worked_example_costs_771_to_the_centavo():
    rows, bends = bill(plan(**WORKED))
    assert fittings(rows) == {'Test PVC 90-degree elbow 20 mm (1/2")': (1, 5), 'Test PVC 90-degree elbow 25 mm (3/4")': (1, 8),
        'Test PVC socket / coupling 20 mm (1/2")': (1, 2), 'Test PVC male threaded adaptor 25 mm (3/4")': (1, 6), 'Test PVC junction box with cover': (1, 20)}
    assert total(rows) == Decimal('771.00') and bends == 0
    # The screen, the CSV and the Excel file are made from the same rows.
    assert cost_summary(rows)['currencies']['PHP']['total'] == 771 and cost_summary(rows)['currencies']['PHP']['fittings'] == 41
    assert sum(sum(group['costs'].values()) for group in grouped_rows(rows)) == 771
    assert sum(row[-1] for row in supplier_rows(rows)) == 771
    assert not any('wiring path' in str(cell) for row in supplier_rows(rows) for cell in row)  # No internal ids for a supplier.


def test_before_acceptance_the_same_amount_stands_apart():
    document = plan(**WORKED)
    for wire in document['generated_wiring']:
        wire.update(disposition='unresolved', assignment_state='unresolved', device_attachments=[], installation_method='unknown', panel_guess=True)
    original = deepcopy(document)
    accepted, waiting = as_accepted(document)
    assert document == original and waiting == {'a', 'b'}
    before, after = bill(document)[0], bill(accepted)[0]
    assert before == [] and difference(before, after, waiting) == dict(path_ids=['a', 'b'], totals={'PHP': Decimal(771)}, incomplete=False)
    assert as_accepted(plan(**WORKED))[1] == set()


def test_homeruns_that_do_not_share_each_get_their_own_fittings():
    assert fittings(bill(plan(**WORKED), limits=())[0]) == {'Test PVC 90-degree elbow 20 mm (1/2")': (3, 15),
        'Test PVC socket / coupling 20 mm (1/2")': (1, 2), 'Test PVC male threaded adaptor 20 mm (1/2")': (2, 8)}


def test_a_box_is_priced_only_for_conduits_up_to_three_quarters_of_an_inch():
    wide = [*PVC, product(4, 'Test PVC conduit 1", (3m/length)', 90, 'length', category='Conduit')]
    assert fittings(bill(plan(**WORKED), wide, limits=((.5, 3), (1, 6)))[0])['Junction box'] == (1, None)


def metal(brand='U'):
    make = lambda identity, name, price, unit='piece': product(identity, name, price, unit, brand, 'CONDUIT - EMT')
    return [WIRE, make(2, 'EMT tube 1/2", per length', 50, 'length'), make(3, 'EMT tube 3/4", per length', 80, 'length'), make(4, 'EMT tube 1", per length', 90, 'length'),
        *(make(20+index, f'EMT {kind} {size}"', index+1) for index, (kind, size) in enumerate((kind, size) for size in ('1/2', '3/4', '1')
            for kind in ('elbow', 'set-screw coupling', 'compression coupling', 'set-screw connector', 'compression connector'))),
        make(50, 'Steel set-screw connector 3/4"', 9), product(51, 'EMT elbow 3/4"', 9, code='OTHER'),
        product(60, 'Junction box - 1/2" KO, gauge 16', 30), product(61, 'Junction box - Combination 1/2"-3/4" KO, gauge 16', 36), product(62, 'Junction box - Cover, gauge 18', 8)]


@pytest.mark.parametrize('style', ['set-screw', 'compression'])
def test_emt_counts_the_kind_that_the_admin_chose_and_a_box_with_a_cover(style):
    counted = fittings(bill(plan(**WORKED), metal(), style=style.replace('-', '_'))[0])
    assert {name: number for name, (number, _) in counted.items()} == {'EMT elbow 1/2"': 1, 'EMT elbow 3/4"': 1, f'EMT {style} coupling 1/2"': 1,
        f'EMT {style} connector 3/4"': 1, 'Junction box - Combination 1/2"-3/4" KO, gauge 16': 1, 'Junction box - Cover, gauge 18': 1}


def test_what_the_price_list_lacks_is_counted_without_a_price():
    # The box has no knockout for a 1" conduit, and this brand has no fittings at all.
    counted = fittings(bill(plan(**WORKED), metal(), limits=((.5, 3), (1, 6)))[0])
    assert counted['Junction box'] == (1, None) and not any('Cover' in name for name in counted)
    rows, _ = bill(plan(**WORKED), PVC[:3])
    assert fittings(rows) == {'Elbow, Test PVC conduit 1/2", (3m/length)': (1, None), 'Elbow, Test PVC conduit 3/4", (3m/length)': (1, None), 'Junction box': (1, None),
        'Coupling, Test PVC conduit 1/2", (3m/length)': (1, None), 'Fitting at the panel, Test PVC conduit 3/4", (3m/length)': (1, None)}
    assert cost_summary(rows)['incomplete'] and total(rows) == 730
    unpriced = [dict(item, unit_price=None) if item['id'] == 10 else item for item in PVC]
    assert fittings(bill(plan(**WORKED), unpriced)[0])['Test PVC 90-degree elbow 20 mm (1/2")'] == (1, None)


def test_imc_brings_its_own_couplings_and_enters_the_panel_with_locknut_and_bushing():
    catalog = [WIRE, *(product(identity, name, 10, unit, 'P', 'CONDUIT - IMC') for identity, name, unit in ((2, 'IMC pipe with 1 coupling 3/4", per length', 'length'),
        (5, 'IMC coupling 3/4"', 'piece'), (6, 'IMC elbow 3/4"', 'piece'), (7, 'IMC L&B (column label as printed) 3/4"', 'piece'), (8, 'IMC bushing 3/4"', 'piece')))]
    assert fittings(bill(plan(a=([(9, 3), (0, 3), (0, 0)], {})), catalog)[0]) == {'IMC elbow 3/4"': (2, 20), 'IMC L&B (column label as printed) 3/4"': (1, 10)}


def test_only_square_turns_get_an_elbow_and_nothing_is_counted_without_a_scale():
    assert [(round(distance, 6), round(angle)) for distance, angle in turns_from_end([dict(x=6, y=3), dict(x=3, y=3), dict(x=0, y=3), dict(x=0, y=0)])] == [(3, 90)]
    rows, bends = bill(plan(a=([(6, 6), (3, 3), (0, 3), (0, 0)], {})))
    assert bends == 1 and fittings(rows)['Test PVC 90-degree elbow 20 mm (1/2")'][0] == 2  # The square turn, and down to the panel.
    assert fittings(bill(plan(**WORKED), scale=None)[0]) == {}


def test_a_version_from_before_fittings_keeps_its_amounts():
    assert style_to_keep(plan(**WORKED), 'compression') == 'compression' and style_to_keep(dict(generated_wiring=[]), 'compression') is None
    assert fittings(bill(plan(**WORKED), style=None)[0]) == {}


def test_wires_follow_the_ceiling_that_was_typed():
    settings = dict(height_mode='custom', floor_to_ceiling_height_meters=2.7)
    assert height_context(settings)['service_height_above_floor_meters'] == 2.7
    assert height_context(dict(settings, service_height_above_floor_meters=2.5))['service_height_above_floor_meters'] == 2.5


def test_the_total_rises_by_exactly_what_was_shown_before_acceptance():
    import tests.test_plan_interpretation_api as fixtures
    from app.models import Material, MaterialPrice, PageScaleSetting, SymbolLegend
    from app.models.application_defaults import ApplicationDefaults
    from app.services.application_defaults_service import Defaults
    fixture = fixtures.PlanInterpretationApiTests
    fixture.setUpClass()
    legends, goods = [], []
    try:
        with Session(fixture.engine) as db:
            rows = [SymbolLegend(class_id=number, name=name, is_active=True) for number, name in ((910, 'Panelboard'), (911, 'Homerun direct to panelboard'))]
            db.add_all(rows); db.flush(); legends = [row.id for row in rows]
            made = [Material(code=f'TFIT-{m["id"]}', name=m['name'], category=m['category'], unit=m['unit'], is_active=True) for m in PVC]
            db.add_all(made); db.flush(); goods = [m.id for m in made]
            db.add_all([MaterialPrice(material_id=identity, version_number=1, unit_price=m['unit_price'], currency='PHP', unit=m['unit'], effective_at=datetime(2026, 1, 1),
                changed_by_user_id=fixture.ids['admin']) for identity, m in zip(goods, PVC)])
            wire, small, big = goods[:3]
            db.add(ApplicationDefaults(id=1, revision=1, updated_by_user_id=fixture.ids['admin'], document=Defaults(wire_conduit_pairs=[dict(wire_material_id=wire, conduit_material_id=small,
                conduit_meters_per_unit=3, conduit_options=[small, big], specification='Test', conduit_fill=[dict(nominal_inches=.5, max_wires=3), dict(nominal_inches=.75, max_wires=6)])]).model_dump(mode='json')))
            db.execute(update(PageScaleSetting).where(PageScaleSetting.floor_plan_page_id == fixture.ids['page']).values(pixels_per_meter=20)); db.commit()
        case = fixture(); case.setUp(); case._login()
        payload = case._review_payload(complete=False, approved=False)
        device = lambda number, kind, x, y: dict(id=f'manual-symbol-{number:04d}', disposition='added', symbol_legend_id=legends[kind], center=dict(x=x, y=y))
        payload['symbols'] = [dict(symbol, disposition='rejected') for symbol in payload['symbols']]+[device(1, 0, 60, 150), device(2, 1, 200, 80), device(3, 1, 240, 220)]
        root = f'/api/floor-plans/{fixture.ids["floor_plan"]}/interpretation/reviews'
        saved = fixture.client.post(root, json=payload)
        assert saved.status_code == 201, saved.text
        saved = saved.json()
        ask = f'/api/projects/{fixture.ids["project"]}/bom/preview?floor_plan_id={fixture.ids["floor_plan"]}&processing_job_id={saved["processing_job_id"]}'
        chosen = fixture.client.put(f'/api/projects/{fixture.ids["project"]}/client-pricing/item-assignments/materials', headers={'Origin': 'http://localhost:5173'},
            json=dict(request_id=str(uuid4()), expected_version=0, floor_plan_id=fixture.ids['floor_plan'], settings=dict(wire=str(wire), conduit=str(small))))
        assert chosen.status_code == 200, chosen.text
        wires = [{key: value for key, value in item.items() if value is not None} for item in saved['review']['generated_wiring']]
        assert len(wires) == 2 and all(item['disposition'] == 'unresolved' for item in wires)

        def planning(generated):
            answer = fixture.client.post(ask, json=dict(payload, generated_wiring=generated, expected_revision_number=1))
            assert answer.status_code == 200, answer.text
            return answer.json()['planning']
        spent = lambda result: Decimal(str(result['priced_subtotals'].get('PHP', 0)))
        waiting = planning(wires)
        shown = Decimal(str(waiting['waiting_homeruns']['totals']['PHP']))
        assert waiting['waiting_homeruns']['path_ids'] == sorted(item['id'] for item in wires) and shown > 0
        assert not any(row['kind'] in ('path', 'fitting') for row in waiting['items'])
        # The editor accepts a homerun like this.
        centers = {symbol['id']: symbol['center'] for symbol in payload['symbols'] if symbol['disposition'] == 'added'}
        done = [dict(item, disposition='accepted', assignment_state=None, installation_method='concealed_in_ceiling', line_style='solid', place_assumed=True,
            points=[centers[item['source_device_id']], *item['points'][1:-1], centers[item['target_id']]],
            device_attachments=[*([a for a in item.get('device_attachments', []) if a['point_index'] == 0] or [dict(symbol_id=item['source_device_id'], point_index=0)]),
                dict(symbol_id=item['target_id'], point_index=len(item['points'])-1)]) for item in wires]
        after = planning(done)
        assert after['waiting_homeruns'] is None and any(row['kind'] == 'fitting' for row in after['items'])
        assert spent(after)-spent(waiting) == shown
        # One accepted, one not: the pieces are rounded for both together.
        half = planning([done[0], wires[1]])
        assert spent(half)+Decimal(str(half['waiting_homeruns']['totals']['PHP'])) == spent(after)
        # Accepted and saved: the saved list, both files and the Client's cost say the same.
        stored = fixture.client.post(root, json=dict(payload, generated_wiring=done, expected_revision_number=1))
        assert stored.status_code == 201, stored.text
        choice = f'floor_plan_id={fixture.ids["floor_plan"]}&processing_job_id={saved["processing_job_id"]}'
        project = f'/api/projects/{fixture.ids["project"]}'
        assert spent(fixture.client.get(f'{project}/bom?{choice}').json()['planning']) == spent(after)
        download = fixture.client.get(f'{project}/bom.csv?{choice}')
        assert download.status_code == 200, download.text
        table = list(csv.reader(StringIO(download.text.lstrip('\ufeff'))))
        start = next(index for index, row in enumerate(table) if row[:2] == ['Category', 'Product name'])
        lines = [row for row in table[start+1:] if len(row) == 10 and row[9] and row[1] in {m['name'] for m in PVC}]
        assert sum(Decimal(row[9].replace(',', '')) for row in lines) == spent(after)
        assert any(row[0] == 'Conduit fittings' or 'elbow' in row[1] for row in lines)
        sheet = fixture.client.get(f'{project}/bom.csv?{choice}&format=xlsx')
        book = zipfile.ZipFile(BytesIO(sheet.content))
        text = ''.join(book.read(name).decode('utf8', 'ignore') for name in book.namelist() if name.endswith('.xml'))
        assert all(row[1] in html.unescape(text) for row in lines)
        with Session(fixture.engine) as db:
            from app.models import FloorPlanInterpretationReview as Review, User
            review = db.scalars(select(Review).where(Review.interpretation_run_id == fixture.ids['run']).order_by(Review.revision_number.desc())).first()
            assert json.loads(review.review_json)['homerun_fittings'] == 'set_screw'
            admin = db.get(User, fixture.ids['admin'])
            captured = json.loads(json.dumps(capture_plan(db, admin, fixture.ids['project'], review.id)['source_items'], default=str))
            assert any(row['kind'] == 'fitting' for row in captured)
            client = Decimal(summary(captured)['total'])
            # A new price is a new row. What the Client was given does not move.
            db.add(MaterialPrice(material_id=goods[3], version_number=2, unit_price=Decimal(500), currency='PHP', unit='piece', effective_at=datetime(2026, 1, 2), changed_by_user_id=fixture.ids['admin']))
            db.flush()
            again = capture_plan(db, admin, fixture.ids['project'], review.id)['source_items']
            assert Decimal(summary(captured)['total']) == client < Decimal(summary(json.loads(json.dumps(again, default=str)))['total'])
            db.rollback()
    finally:
        with fixture.engine.begin() as connection:
            for table, ids in (('material_prices', goods), ('materials', goods)):
                for identity in ids:
                    connection.exec_driver_sql(f'DELETE FROM {table} WHERE {"material_id" if table == "material_prices" else "id"}=%s', (identity,))
            connection.exec_driver_sql('DELETE FROM application_defaults')
            connection.exec_driver_sql('DELETE FROM item_price_assignments')
        fixture().setUp()
        with fixture.engine.begin() as connection:
            for identity in legends:
                connection.exec_driver_sql('DELETE FROM symbol_legends WHERE id=%s', (identity,))
        fixture.tearDownClass()


def rigid(name, *others):
    return [WIRE, product(2, name, 50, 'length', 'NICHI', 'CONDUIT'), *others]


ONE = dict(a=([(9, 3), (0, 3), (0, 0)], {}))


def test_locknut_and_bushing_sold_apart_are_two_products_of_the_same_brand():
    parts = [product(5, 'IMC elbow 3/4"', 10, code='NICHI'), product(6, 'IMC steel locknut 3/4"', 3, code='NICHI'), product(7, 'IMC bushing 3/4"', 7, code='NICHI'),
        product(8, 'IMC reducer bushing 3/4" x 1/2"', 23, code='NICHI'), product(9, 'Zinc locknut 3/4"', 2, code='NICHI'),
        product(10, 'IMC locknut 3/4"', 1, code='P'), product(11, 'IMC L&B (column label as printed) 3/4"', 1, code='P')]
    assert fittings(bill(plan(**ONE), rigid('IMC pipe with coupling 3/4", per length', *parts))[0]) == {
        'IMC elbow 3/4"': (2, 20), 'IMC steel locknut 3/4"': (1, 3), 'IMC bushing 3/4"': (1, 7)}


def test_a_brand_without_a_fitting_takes_the_cheapest_of_another_brand():
    parts = [product(5, 'RSC elbow 20mm (3/4")', 10, code='NICHI'), product(6, 'RSC coupling 20mm (3/4")', 4, code='NICHI'),
        product(7, 'IMC locknut 3/4"', 9, code='P'), product(8, 'IMC steel locknut 3/4"', 3, code='H'), product(9, 'IMC locknut 3/4"', None, code='Q'),
        product(10, 'IMC bushing 3/4"', 7, code='H'), product(11, 'IMC bushing 1"', 1, code='H')]
    counted = fittings(bill(plan(**ONE), rigid('RSC pipe 20mm (3/4"), per length', *parts))[0])
    assert counted['IMC steel locknut 3/4"'] == (1, 3) and counted['IMC bushing 3/4"'] == (1, 7) and counted['RSC elbow 20mm (3/4")'] == (2, 20)
    imc = [product(5, 'IMC elbow 3/4"', 30, code='P'), product(6, 'RSC elbow 20mm (3/4")', 1, code='P')]  # An RSC elbow is not an IMC elbow.
    assert fittings(bill(plan(**ONE), rigid('IMC pipe with coupling 3/4", per length', *imc))[0])['IMC elbow 3/4"'] == (2, 60)


@pytest.mark.parametrize('pipe, fits', [('Metal flexible conduit 3/4", per roll (30 m)', 'BX connector, straight 3/4"'),
    ('Liquid-tight flexible conduit, soft type 3/4", per m', 'Liquid-tight connector, straight 3/4"'),
    ('Hard liquid-tight flexible conduit (with filler cord) 3/4", per m', 'Liquid-tight connector, straight 3/4"')])
def test_flexible_conduit_needs_only_its_connector(pipe, fits):
    parts = [product(5, 'BX connector, straight 3/4"', 5), product(6, 'BX connector, angle 3/4"', 5), product(7, 'Liquid-tight connector, straight 3/4"', 5),
        product(8, 'Liquid-tight connector, angle 3/4"', 5), product(9, 'BX connector, straight 1"', 5)]
    assert fittings(bill(plan(**ONE), rigid(pipe, *parts))[0]) == {fits: (1, 5)}
    assert fittings(bill(plan(**ONE), rigid(pipe))[0]) == {f'Fitting at the panel, {pipe}': (1, None)}


@pytest.mark.parametrize('inches, words, box', [(1, '1"', 'Fumaco pull box with cover 6 x 6 x 4 inch gauge 18'), (1.25, '1-1/4"', 'Fumaco pull box with cover 8 x 8 x 4 inch gauge 18'),
    (2, '2"', 'Fumaco pull box with cover 12 x 12 x 4 inch gauge 18'), (2.5, '2-1/2"', None)])
def test_a_big_conduit_gets_a_pull_box_six_times_its_size(inches, words, box):
    boxes = [product(70+side, f'Fumaco pull box with cover {side} x {side} x 4 inch gauge 18', side) for side in (12, 8, 6)]
    twice = product(90, 'Pull box - Fumaco 6 x 6 x 4 inch gauge 18 with cover', 6)
    wide = [*PVC, product(4, f'Test PVC conduit {words}, (3m/length)', 90, 'length', category='Conduit'), *boxes, twice, product(91, 'Pull box - Orbit 884-50 steel enclosure', 1)]
    counted = fittings(bill(plan(**WORKED), wide, limits=((.5, 3), (inches, 6)))[0])
    assert counted[box or 'Junction box'][0] == 1 and (counted[box or 'Junction box'][1] is None) == (box is None)
    assert not any('cover' in name.lower() and 'pull box' not in name.lower() for name in counted)
