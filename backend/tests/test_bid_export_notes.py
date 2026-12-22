"""T3.4b: labor and markup rows in the BOM CSV and XLSX exports (pure formatting)."""
from io import BytesIO
from zipfile import ZipFile

from app.services.bom_export import bid_notes, supplier_csv
from app.services.bom_spreadsheet import supplier_xlsx

FULL = {'kind': 'finalized', 'binding': True, 'currency': 'PHP', 'material_total': '600.00', 'extra_charge_percent': '5.00',
        'extra_charge_amount': '30.00', 'labor_rate': '450.50', 'floor_area_square_meters': '80.50', 'labor_amount': '36265.25',
        'subtotal': '36895.25', 'markup_percent': '12.50', 'markup_amount': '4611.91', 'grand_total': '41507.16'}
AMOUNTS = {key: FULL[key] for key in ('kind', 'binding', 'currency', 'material_total', 'extra_charge_amount',
                                      'labor_amount', 'markup_amount', 'grand_total')}
PREVIEW = {'kind': 'preview', 'binding': False, 'labor_rate_per_square_meter': '450.50', 'extra_charge_percent': '5.00',
           'markup_percent': None}


def test_finalized_bid_rows_show_rates_only_when_given():
    assert bid_notes(None) == []
    assert bid_notes(FULL) == [
        ['FINAL BID', 'Materials (approved BOM)', 'PHP', '600.00'],
        ['FINAL BID', 'Extra charges (5.00% of materials)', 'PHP', '30.00'],
        ['FINAL BID', 'Labor (80.50 m² × PHP 450.50)', 'PHP', '36265.25'],
        ['FINAL BID', 'Markup (12.50%)', 'PHP', '4611.91'],
        ['FINAL BID', 'Final bid total', 'PHP', '41507.16']]
    assert [row[1] for row in bid_notes(AMOUNTS)] == ['Materials (approved BOM)', 'Extra charges', 'Labor', 'Markup', 'Final bid total']


def test_preview_rows_are_labelled_not_binding_and_name_unset_rates():
    assert bid_notes(PREVIEW) == [
        ['LABOR AND MARKUP PREVIEW (NOT BINDING)', 'Labor rate per m²', '450.50',
         'Labor is added when the Admin finalizes the bid with the floor area.'],
        ['LABOR AND MARKUP PREVIEW (NOT BINDING)', 'Extra charges % of materials', '5.00'],
        ['LABOR AND MARKUP PREVIEW (NOT BINDING)', 'Markup %', 'Not set']]
    assert bid_notes({**PREVIEW, 'outdated': True})[0] == [
        'LABOR AND MARKUP PREVIEW (NOT BINDING)', 'The last final bid used an earlier approved BOM. Finalize the bid again.']


def test_rows_reach_the_csv_and_the_spreadsheet():
    text = supplier_csv([], {'PHP': '600.00'}, notes=bid_notes(FULL))
    assert '"FINAL BID","Final bid total","PHP","41507.16"' in text
    with ZipFile(BytesIO(supplier_xlsx([], {'PHP': '600.00'}, notes=bid_notes(PREVIEW)))) as archive:
        sheet = archive.read('xl/worksheets/sheet1.xml').decode()
    assert 'LABOR AND MARKUP PREVIEW (NOT BINDING) | Labor rate per m² | 450.50' in sheet
