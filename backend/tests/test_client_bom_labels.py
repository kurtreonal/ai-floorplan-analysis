"""Panel audit A-14: Client BOM path rows read as purchases, not internal records."""
from decimal import Decimal

from app.services.approved_bom_publication import summary


def _path(kind, name, path_id, meters='9.6000', **extra):
    return dict(kind='path', material_kind=kind, name=name, path_id=path_id, unit='meter',
                quantity=Decimal(meters), line_total=None, unit_price=None, currency=None,
                layout_category='power', paired_path_component=True, **extra)


def test_unchosen_path_products_are_named_by_what_is_missing_and_merge_across_paths():
    rows = [
        _path('wire', 'Wire/cable \u2014 wiring path manual-wiring-0001', 'manual-wiring-0001'),
        _path('conduit', 'Wiring path \u2014 type not specified', 'manual-wiring-0001'),
        _path('wire', 'Wire/cable \u2014 wiring path manual-wiring-0002', 'manual-wiring-0002', '3.2500'),
        _path('conduit', 'Wiring path \u2014 type not specified', 'manual-wiring-0002', '3.2500'),
    ]
    items = summary(rows)['items']
    assert [(item['name'], item['quantity']) for item in items] == [
        ('Conduit \u2014 product not chosen', '12.85'), ('Wire/cable \u2014 product not chosen', '12.85')]
    assert all('manual-wiring' not in str(item) for item in items)


def test_a_named_wiring_type_or_chosen_product_keeps_its_name():
    rows = [_path('conduit', 'Concealed PVC conduit', 'manual-wiring-0001'),
            _path('wire', 'Wire/cable \u2014 wiring path manual-wiring-0001', 'manual-wiring-0001',
                  material_name='THHN 3.5 mm\u00b2 wire', material_id=7)]
    items = summary(rows)['items']
    assert sorted(item['name'] for item in items) == ['Concealed PVC conduit', 'THHN 3.5 mm\u00b2 wire']
    assert all('manual-wiring' not in str(item) for item in items)


def test_piece_quantities_stay_whole_and_metres_round_to_two_decimals():
    device = dict(kind='device', name='Duplex outlet', unit='piece', quantity=Decimal('2'),
                  line_total=Decimal('500.00'), unit_price=Decimal('250.00'), currency='PHP', layout_category='power')
    items = summary([device, _path('wire', 'Wire/cable \u2014 wiring path p-1', 'p-1', '100.0000')])['items']
    assert {item['name']: item['quantity'] for item in items} == {
        'Duplex outlet': '2', 'Wire/cable \u2014 product not chosen': '100.00'}
