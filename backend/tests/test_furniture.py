"""Furniture on a plan: which pieces the server takes. How it is saved is tested in test_plan_interpretation_api.py."""
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.geometry.furniture import FURNITURE_KINDS
from app.schemas.plan_interpretation import PlanFurniture

CATALOG = json.loads((Path(__file__).resolve().parents[2] / 'frontend/src/features/furniture/catalog.json').read_text(encoding='utf-8'))['pieces']
BED = dict(id='furniture-0001', kind='bed_double_deck', center=dict(x=120.5, y=80), turn_degrees=90, source='manual')


def test_the_server_knows_exactly_the_pieces_of_the_catalog_and_takes_their_usual_sizes():
    assert FURNITURE_KINDS == tuple(piece['id'] for piece in CATALOG)
    for piece in CATALOG:
        assert PlanFurniture(**{**BED, 'kind': piece['id'], 'size_meters': piece['size']}).size_meters == tuple(piece['size'])


def test_a_piece_is_kept_as_it_was_sent_and_its_size_only_when_it_has_its_own():
    changed = dict(BED, turn_degrees=359.5, size_meters=[1.2, 2.3, 1.8], source='detected')
    for piece in (BED, changed):
        assert PlanFurniture.model_validate(piece).model_dump(mode='json') == piece
    assert PlanFurniture(**BED, size_meters=None).model_dump(mode='json') == BED


@pytest.mark.parametrize('wrong', [
    dict(kind='throne'), dict(kind=''), dict(kind=3), dict(kind=None),
    dict(id='furniture-1'), dict(id='furniture-00001'), dict(id='manual-symbol-0001'), dict(id='bed'),
    dict(turn_degrees=-1), dict(turn_degrees=360), dict(turn_degrees='90'), dict(turn_degrees=True), dict(turn_degrees=float('nan')), dict(turn_degrees=None),
    dict(center=dict(x=-1, y=80)), dict(center=dict(x=1)), dict(center=None), dict(center=dict(x=float('inf'), y=80)),
    dict(size_meters=[1, 2]), dict(size_meters=[1, 2, 1, 1]), dict(size_meters=[.09, 2, 1]), dict(size_meters=[1, 10.1, 1]), dict(size_meters=[1, 2, 0]),
    dict(size_meters=[1, 2, 5.1]), dict(size_meters=[1, '2', 1]), dict(size_meters=[1, 2, float('nan')]), dict(size_meters=2),
    dict(source='somewhere'), dict(source=None), dict(price=100), dict(symbol_legend_id=3),
], ids=str)
def test_anything_else_is_refused(wrong):
    with pytest.raises(ValidationError):
        PlanFurniture.model_validate({**BED, **wrong})


@pytest.mark.parametrize('missing', ['id', 'kind', 'center', 'turn_degrees', 'source'])
def test_nothing_is_guessed(missing):
    with pytest.raises(ValidationError):
        PlanFurniture.model_validate({key: value for key, value in BED.items() if key != missing})
