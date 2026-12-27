"""Which wire and conduit products a draft may use, and applying the chosen one."""
import math
import re


def conduit_choices(materials):
    return [m for m in materials if re.match(r'^conduit\b', m.get('category') or '', re.I)
            and re.search(r'\b(?:pipe|tube|tubing|conduit)\b', m['name'], re.I)
            and m['unit'] in ('meter', 'length', 'roll') and m['unit_price'] is not None]


def product_brand(product):
    return (product.get('assembly') or {}).get('brand') or {
        'PANASONIC':'Panasonic','HEWITT':'Hewitt-Dade / Lexington','NICHI':'Nichi',
        'BELDEN':'Belden','ALANTEK':'Alantek','COMMSCOPE':'CommScope','MOLDEX':'Moldex','PHELPDODGE':'Phelps Dodge',
    }.get(product.get('code','').split('-')[0])


def apply_conduit_choice(rows, materials, material_id):
    """Explicit draft SKU; never equate a purchase stick/length with one metre."""
    matches = [m for m in conduit_choices(materials) if m['id'] == material_id]
    if len(matches) != 1:
        raise ValueError('Choose an active priced conduit material.')
    material = matches[0]
    for row in rows:
        if (row['kind'] == 'path' and (row.get('canonical') or row.get('origin') in ('observed', 'generated', 'manual', 'mixed'))
                and row['unit'] in ('meter', 'source pixel') and (row.get('material_kind') == 'conduit'
                    or not row.get('material_kind') and re.search(r'\bconduit\b', row['name'], re.I))):
            row.update(preferred_material_id=material_id,
                       basis=row['basis'] + ' Draft material choice; a non-metre purchase unit requires an explicit conversion.')


def wire_choices(materials):
    # Explicit selection only: data cable is never silently mapped to power wire.
    return [m for m in materials if m['unit'] in ('meter', 'roll', 'length')
            and (re.search(r'\b(?:wire|cable)\b', m['name'], re.I) or re.search(r'\b(?:COPPER|FIBER)\s*(?:-\s*)?CABLES?\b',m.get('category',''),re.I))
            and not re.search(r'\b(?:connector|tray|tie|clip|lug|gland|manager|patchcord|patch cord|panel)\b', m['name'], re.I)]


def wire_unit_length(material):
    if material['unit'] == 'meter':
        return 1
    # Only an explicit purchase-length annotation; never infer from brand/gauge.
    if material.get('meters_per_unit'):
        return float(material['meters_per_unit'])
    values = re.findall(r'\((\d+(?:\.\d+)?)\s*(?:m|mtr|meters?|metres?)(?:\s*/\s*(?:rl|roll|length|len))?\)', material['name'], re.I)
    return float(values[0]) if len(values) == 1 and float(values[0]) > 0 else None


def apply_wire_choice(rows, materials, material_id, *, meters_per_unit=None, price_per_meter=None):
    matches = [m for m in wire_choices(materials) if m['id'] == material_id]
    if material_id is not None and len(matches) != 1:
        raise ValueError('Choose an active wire/cable product.')
    if meters_per_unit is not None and (not math.isfinite(meters_per_unit) or not 0 < meters_per_unit <= 100000):
        raise ValueError('Invalid wire purchase length.')
    if matches and matches[0]['unit'] == 'meter' and meters_per_unit not in (None, 1):
        raise ValueError('A metre-priced wire already uses one metre per unit.')
    if price_per_meter is not None and (not math.isfinite(price_per_meter) or not 0 <= price_per_meter <= 1_000_000_000):
        raise ValueError('Invalid custom wire price.')
    if material_id is None and price_per_meter is None:
        raise ValueError('Choose a wire product or enter a custom wire price.')
    factor = meters_per_unit if meters_per_unit is not None else wire_unit_length(matches[0]) if matches else None
    # Draft route-length pricing, not an extra surcharge or conductor takeoff.
    additions = []
    for row in rows:
        if row['kind'] == 'path' and (row.get('canonical') or row.get('origin') in ('observed', 'generated', 'manual', 'mixed')):
            if row.get('paired_path_component') and row.get('material_kind') != 'wire':
                continue
            value = dict(row, name=row['name'] if row.get('paired_path_component') else 'Wire/cable — ' + row['name'],
                preferred_material_id=material_id, material_kind='wire',
                wire_meters_per_unit=factor, custom_wire_price_per_meter=price_per_meter,
                unit='source pixel' if row['unit'] == 'source pixel' else 'meter',
                basis=row['basis'] + ' Draft cable route length; no extra allowance added. '
                      'Not conductor purchase quantity; gauge/count remain unspecified.'
                      + (f' Purchase price divided by explicit {factor} metres per unit.' if factor else ' Enter metres per purchase unit for roll pricing.'))
            if row.get('paired_path_component'):
                row.update(value)
            else:
                additions.append(value)
    rows.extend(additions)
