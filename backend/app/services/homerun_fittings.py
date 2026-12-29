"""Fittings of homerun conduits, counted from the route, and what homeruns nobody accepted yet would cost.

The owner's rules (28 December 2026): one elbow for each 90-degree turn, also where the conduit turns to the
panel; one coupling for each joint between two pieces on a straight part; one fitting where a conduit enters
the panel; one junction box where homeruns meet and continue in one conduit. Other wiring has no fittings.
Products and prices come from the price list. Without a match a fitting is counted without a price.
"""
from decimal import Decimal
import math
import re

from app.geometry.path_lengths import turns_from_end
from app.services.product_compatibility import inch_sizes

HOMERUN = re.compile(r'home.?run', re.I)
OTHER_SYSTEM = re.compile(r'cctv|security|datacom|telephone|monitor', re.I)
COUNTED = ('accepted', 'corrected', 'added')
TO_A_PANEL = ('device', 'other_floor')
STYLES = {'set_screw': r'\bset[- ]screw\b', 'compression': r'\bcompression\b'}
# A bigger conduit does not fit the knockouts of a junction box. It gets a square pull box.
LARGEST_CONDUIT_IN_A_BOX = .75
# The electrical code: where wires turn, a pull box is six times as long as its biggest conduit is wide.
PULL_BOX_RATIO = 6
PULL_BOX = re.compile(r'\bpull box\b.*?\b(\d+(?:\.\d+)?) x (\d+(?:\.\d+)?) x \d+(?:\.\d+)? inch\b', re.I)
LABELS = dict(elbow='Elbow', coupling='Coupling', entry='Fitting at the panel', locknut='Locknut at the panel', bushing='Bushing at the panel',
    box='Junction box', cover='Junction box cover')
# What a conduit of each family enters the panel with. In VED's price list "IMC L&B" costs a locknut plus a bushing.
ENTRY = dict(EMT=r'\bconnector\b', IMC=r'\bL\s?&\s?B\b|\blocknut (?:and|&) bushing\b', RSC=r'\bthreaded adapt[oe]r\b', PVC=r'\bthreaded adapt[oe]r\b')
# Flexible conduit bends by itself and comes on a roll, so it only needs its connector.
FLEXIBLE = ((r'\bliquid-?tight flexible conduit\b', r'\bliquid-?tight connector, straight\b'), (r'\bmetal flexible conduit\b', r'\bBX connector, straight\b'))


def style_to_keep(document, style):
    """A saved plan remembers its kind of fittings. A version without one was counted before fittings were."""
    counted = any(wire.get('target_kind') in TO_A_PANEL and wire.get('disposition') in COUNTED
                  for wire in document.get('generated_wiring', []))
    return style if counted else None


def path_from_panel(run):
    """(length in metres, [(metres from the panel, angle)]) of a homerun, without the part up or down to its panel.

    From a panel on another floor it runs over that floor first, then up or down between the floors.
    """
    own = sum(math.dist((a['x'], a['y']), (b['x'], b['y'])) for a, b in zip(run['points'], run['points'][1:]))/run['scale']
    tail, start, turns = run.get('tail'), 0.0, []
    if tail:
        start = tail['horizontal']+tail['rise']
        turns += tail['turns']
        if tail['rise'] > 1e-6:
            turns += [(tail['horizontal'], 90.0)]*(tail['horizontal'] > 1e-6)+[(start, 90.0)]
    return start+own, turns+[(start+distance/run['scale'], angle) for distance, angle in turns_from_end(run['points'])]


def conduit_parts(run, near, far, drop):
    """Turns and straight parts of one conduit, between two distances from the panel in metres.

    A turn at the end of a part is inside a junction box, so it needs no elbow.
    """
    turns = [(distance, angle) for distance, angle in path_from_panel(run)[1] if near+1e-6 < distance < far-1e-6]
    stops = [near, *(distance for distance, _ in turns), far]
    square = sum(abs(angle-90) <= 5 for _, angle in turns)
    parts = dict(elbow=square, other_bends=len(turns)-square, entry=0, boxes=[], straights=[b-a for a, b in zip(stops, stops[1:])])
    if near <= 1e-6:
        parts['entry'] = 1
        if drop > 1e-6:
            parts['elbow'] += 1
            parts['straights'].append(drop)
    return parts


def _family(name):
    found = re.search(r'\b(EMT|IMC|RSC|PVC)\b', name, re.I)
    return found[1].upper() if found else None


def _brand(material):
    return (material.get('code') or '').split('-')[0]


def _only(options):
    return options[0] if len(options) == 1 else None


def _cheapest(options):
    priced = [m for m in options if m['unit_price'] is not None]
    return min(priced, key=lambda m: (Decimal(str(m['unit_price'])), m['id'])) if priced else None


def _flexible(conduit):
    """The words of the connector of a flexible conduit, or None for a rigid one."""
    return next((connector for pipe, connector in FLEXIBLE if re.search(pipe, conduit['name'], re.I)), None)


def _product(kind, conduit, size, catalog, style):
    """The one fitting of the same brand, family and size. A brand without it takes the cheapest of another brand."""
    family, flexible = _family(conduit['name']), _flexible(conduit)
    if size is None or (family is None and not (flexible and kind == 'entry')):
        return None
    if family is None:
        return _only([m for m in catalog if m['unit'] == 'piece' and re.search(flexible, m['name'], re.I) and inch_sizes(m['name']) == {size}])
    words = dict(elbow=r'\belbow\b', coupling=r'\bcoupling\b', entry=ENTRY[family], locknut=r'\blocknut\b(?! (?:and|&))', bushing=r'(?<!reducer )\bbushing\b')[kind]
    # The thread of IMC and RSC is the same, so an RSC pipe takes the locknut and bushing of IMC.
    families = {'IMC', 'RSC'} if kind in ('locknut', 'bushing') else {family}
    found = [m for m in catalog if m['unit'] == 'piece' and _family(m['name']) in families
        and re.search(words, m['name'], re.I) and inch_sizes(m['name']) == {size}
        and (family != 'EMT' or kind == 'elbow' or re.search(STYLES[style], m['name'], re.I))]
    own = [m for m in found if _brand(m) == _brand(conduit)]
    return _only(own) if own else _cheapest(found) if family in ('IMC', 'RSC') else None


def _entry(conduit, size, catalog, style):
    """What the conduit enters the panel with: one product, or a locknut and a bushing that are sold apart."""
    one = _product('entry', conduit, size, catalog, style)
    if _family(conduit['name']) not in ('IMC', 'RSC') or (one and _brand(one) == _brand(conduit)):
        return [('entry', one)]
    both = [(kind, _product(kind, conduit, size, catalog, style)) for kind in ('locknut', 'bushing')]
    return both if all(product for _, product in both) else [('entry', one)]


def _pull_box(size, catalog):
    """The smallest square pull box that is long enough for its biggest conduit."""
    boxes = [(float(found[1]), m) for m in catalog if m['unit'] == 'piece' and (found := PULL_BOX.search(m['name'])) and float(found[1]) == float(found[2])]
    side = min((side for side, _ in boxes if side >= size*PULL_BOX_RATIO), default=None)
    return _cheapest([m for each, m in boxes if each == side])


def _boxes(conduit, sizes, catalog):
    """PVC has its own box. Metal conduit gets the box with combined knockouts, and its cover. A big conduit gets a pull box."""
    if None in sizes:
        return [('box', None)]
    if max(sizes) > LARGEST_CONDUIT_IN_A_BOX:
        return [('box', _pull_box(max(sizes), catalog))]
    pieces = [m for m in catalog if m['unit'] == 'piece' and re.search(r'\bjunction box\b', m['name'], re.I)]
    if _family(conduit['name']) == 'PVC':
        return [('box', _only([m for m in pieces if _family(m['name']) == 'PVC' and _brand(m) == _brand(conduit)]))]
    metal = [m for m in pieces if _family(m['name']) is None]
    box = _only([m for m in metal if re.search(r'\bcombination\b', m['name'], re.I) and sizes <= inch_sizes(m['name'])])
    cover = _only([m for m in metal if re.search(r'-\s*cover\b', m['name'], re.I)])
    return [('box', box), ('cover', cover)] if box else [('box', None)]


def _joints(row, conduit, straights):
    """Pieces put end to end on a straight part. Conduit sold with its coupling brings one for each joint."""
    piece = row.get('purchase_increment_meters') or (row.get('purchase_meters_per_unit') if conduit['unit'] != 'meter' else None)
    if not piece or _flexible(conduit) or re.search(r'\bwith (?:\d+ )?coupling\b', conduit['name'], re.I):
        return 0
    return sum(max(0, math.ceil(length/float(piece)-1e-6)-1) for length in straights)


def add_fittings(rows, catalog_for, style_for):
    """The rows with one line for each fitting product of a plan, and how many turns are not 90 degrees."""
    counts, bends = {}, 0
    for row in rows:
        parts = row.pop('fitting_parts', None)
        style = style_for(row.get('floor_plan_id'))
        if not parts or not style:
            continue
        catalog = catalog_for(row.get('floor_plan_id'))
        conduit = next((m for m in catalog if m['id'] == row.get('material_id')), None)
        if conduit is None:
            continue  # The conduit itself still has to be chosen. Its line says so.
        bends += parts['other_bends']
        sizes = inch_sizes(conduit['name'])
        size = next(iter(sizes)) if len(sizes) == 1 else None
        needed = [(kind, _product(kind, conduit, size, catalog, style), number, size) for kind, number in (
            ('elbow', 0 if _flexible(conduit) else parts['elbow']), ('coupling', _joints(row, conduit, parts['straights']))) if number]
        if parts['entry']:
            needed += [(kind, product, parts['entry'], size) for kind, product in _entry(conduit, size, catalog, style)]
        for meeting in parts['boxes']:
            needed += [(kind, product, 1, None) for kind, product in _boxes(conduit, {*meeting, size}, catalog)]
        for kind, product, number, inches in needed:
            key = (row.get('floor_id'), row.get('floor_plan_id'), row.get('page_id'), row.get('layout_category'), kind,
                product['id'] if product else (conduit['id'], inches))
            line = counts.get(key)
            if line is None:
                name = LABELS[kind] if product or inches is None else f'{LABELS[kind]}, {conduit["name"]}'
                price = product['unit_price'] if product else None
                line = counts[key] = dict({field: row.get(field) for field in ('floor_id', 'floor_plan_id', 'page_id', 'candidate_run_id',
                        'layout_category', 'origin', 'scale_basis', 'scale_approved', 'measurement_state', 'saved_route_version_id')},
                    kind='fitting', material_kind='fitting', fitting=kind, name=name, path_ids=[], quantity=Decimal(0), unit='piece',
                    material_id=product['id'] if product else None, material_name=product['name'] if product else None,
                    unit_price=price, currency=product['currency'] if product else None, line_total=None,
                    price_source=product.get('price_source', 'catalog') if product else None, price_revision_id=product.get('price_revision_id') if product else None,
                    pricing_state='missing_price' if price is None else 'priced', estimated=False,
                    basis='Counted from the homerun route by VED\'s rules for elbows, couplings, panel fittings and junction boxes.')
            line['quantity'] += number
            line['path_ids'] = sorted({*line['path_ids'], *(row.get('path_ids') or [])})
            line['estimated'] = line['estimated'] or bool(row.get('estimated'))
            if line['unit_price'] is not None:
                line['line_total'] = line['quantity']*Decimal(str(line['unit_price']))
    return rows+list(counts.values()), bends


def _waiting(document):
    names = {s['id']: s.get('class_name') or s.get('name') or '' for s in document.get('symbols', []) if s.get('disposition') != 'rejected'}
    for wire in document.get('generated_wiring', []):
        name = names.get(wire.get('source_device_id'), '')
        if (wire.get('disposition') != 'rejected' and not wire.get('suppression_reason') and HOMERUN.search(name) and not OTHER_SYSTEM.search(name)
                and (wire.get('disposition') == 'unresolved' or wire.get('assignment_state') == 'unresolved')):
            yield wire['id']


def as_accepted(document):
    """A copy with every homerun accepted, as the editor would do it, and the ids of those nobody accepted yet."""
    waiting = set(_waiting(document))
    centers = {s['id']: s.get('center') for s in document.get('symbols', []) if s.get('disposition') != 'rejected'}

    def accept(wire):
        wire = dict(wire, disposition='accepted', assignment_state=None, panel_guess=False,
            points=list(wire['points']), device_attachments=list(wire.get('device_attachments') or []))
        if wire.get('installation_method') in (None, 'unknown'):
            wire.update(installation_method='concealed_in_ceiling', place_assumed=True)
        taken = {a['point_index'] for key in ('device_attachments', 'junction_attachments') for a in wire.get(key) or []}
        last = len(wire['points'])-1
        for index, identity in ((0, wire.get('source_device_id')), (last, wire.get('target_id') if wire.get('target_kind') == 'device' else None)):
            if index not in taken and centers.get(identity):
                wire['points'][index] = dict(centers[identity])
                wire['device_attachments'].append(dict(symbol_id=identity, point_index=index))
        return wire
    return dict(document, generated_wiring=[accept(w) if w['id'] in waiting else w for w in document.get('generated_wiring', [])]), waiting


def difference(accepted, everything, waiting):
    """What the total rises by when the waiting homeruns are accepted. Whole pieces are bought for the floor together."""
    totals = {}
    for sign, rows in ((-1, accepted), (1, everything)):
        for row in rows:
            if row.get('line_total') is not None:
                totals[row['currency']] = totals.get(row['currency'], Decimal(0))+sign*Decimal(str(row['line_total']))
    own = [row for row in everything if waiting & set(row.get('path_ids') or [])]
    return dict(path_ids=sorted(waiting), totals={currency: amount for currency, amount in totals.items() if amount},
        incomplete=any(row.get('line_total') is None or row.get('missing_vertical_inputs') for row in own))
