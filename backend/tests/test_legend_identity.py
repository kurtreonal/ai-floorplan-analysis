"""Identical catalog names are one symbol: the lowest active id is canonical."""
from types import SimpleNamespace as Row

from app.services.legend_identity import canonical_ids


def test_identical_names_share_the_lowest_active_id():
    rows = [Row(id=7, name='Panelboard [sheet-10:L05]', is_active=False),
            Row(id=9, name='Panelboard [sheet-11:L02]', is_active=True),
            Row(id=12, name='panelboard', is_active=True),
            Row(id=3, name='Duplex convenience outlet', is_active=True)]
    assert canonical_ids(rows) == {7: 9, 9: 9, 12: 9, 3: 3}


def test_inactive_only_group_uses_the_lowest_id_and_unknowns_stay_apart():
    rows = [Row(id=5, name='Old symbol [sheet-1:L01]', is_active=False),
            Row(id=4, name='Old symbol (old)', is_active=False),
            Row(id=20, name='Unknown symbol [sheet-1:L09]', is_active=True),
            Row(id=21, name='Unknown symbol [sheet-2:L09]', is_active=True)]
    assert canonical_ids(rows) == {5: 4, 4: 4, 20: 20, 21: 21}
