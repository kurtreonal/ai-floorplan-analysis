"""Homeruns that run together to one panel share a conduit, when VED's table says the wires fit.

The table is the `conduit_fill` of each wire and conduit pair. Only an Admin fills it in. Without a
number nothing is shared. Circuits and wires stay as they are: only the conduit is counted once.
It says nothing about the current that wires in one conduit may carry. The numbers of a pair that is
marked as a planning guess are estimates, and every decision made with them says so.
"""
from decimal import ROUND_HALF_UP, Decimal
from itertools import combinations
import math
import re

from app.geometry.path_lengths import common_tail_length
from app.services.homerun_fittings import TO_A_PANEL, conduit_parts, path_from_panel
from app.services.product_compatibility import inch_sizes
from app.services.wire_conduit_choices import conduit_choices, wire_unit_length
from app.services.wiring_bom_components import is_single_conductor, path_scope, row_product_text
from app.services.wiring_material_pairing import allowed_conduits

COUNTED = ('accepted', 'corrected', 'added')


def fill_table(pairs):
    """The numbers alone, by wire product, as a saved plan keeps them. JSON has text keys."""
    return {str(pair['wire_material_id']): pair['conduit_fill'] for pair in pairs if pair.get('conduit_fill')}


def rules_to_keep(document, pairs):
    """What a saved plan remembers, so that its amounts stay when VED fills in or changes the table."""
    counted = any(wire.get('target_kind') in TO_A_PANEL and wire.get('disposition') in COUNTED
                  for wire in document.get('generated_wiring', []))
    return fill_table(pairs) if counted else {}


def _series(material):
    """The same kind of conduit in every size has the same words around the numbers."""
    return (material.get('category'), material['unit'], (material.get('code') or '').split('-')[0],
            re.sub(r'[\d\s/.,\-]+', '', material['name'].casefold()))


def _size(material):
    sizes = inch_sizes(material['name'])
    return next(iter(sizes)) if len(sizes) == 1 else None


def _fitting(own, wires, limits, conduits, allowed):
    """The smallest conduit of the same kind, not smaller than their own, that VED says holds this many wires."""
    start = _size(own)
    if start is None:
        return None
    options = [(size, material['id'] != own['id'], material['id'], material) for material in conduits
               if (material['id'] == own['id'] or material['id'] in allowed) and _series(material) == _series(own)
               and (size := _size(material)) is not None and size >= start and limits.get(size, 0) >= wires]
    return min(options, key=lambda option: option[:3])[3] if options else None


def _stretches(members, together):
    """(the homeruns inside, (near, far)) for each part of the way that two or more of them share, in metres from the panel."""
    found = {}
    for one in members:
        ends = sorted({together.get((one, other), 0.0) for other in members if other != one})
        for near, far in zip([0.0, *ends], ends):
            inside = tuple(sorted(other for other in members if other == one or together.get((one, other), 0.0) >= far))
            if far > near:
                found[inside] = near, far
    return sorted(found.items())


def _together(one, other):
    """How far two homeruns to one panel run together, in metres from it."""
    ends = [(run['points'][-1]['x'], run['points'][-1]['y']) for run in (one, other)]
    if one['separate'] or other['separate'] or math.dist(*ends) > 1e-6:
        return 0.0
    tail = one.get('tail')  # The same for both: they go through to the panel's floor at one place.
    return round(common_tail_length(one['points'], other['points'])/one['scale']+(tail['horizontal']+tail['rise'] if tail else 0.0), 6)


def _metres(value):
    return Decimal(str(value)).quantize(Decimal('.0001'), rounding=ROUND_HALF_UP)


def _shorter(row, horizontal, vertical):
    row['horizontal_meters'], row['vertical_meters'] = horizontal, vertical
    row['quantity'] = _metres(horizontal+vertical)
    if row.get('line_total') is not None and row.get('unit_price') is not None:
        row['line_total'] = row['quantity']*Decimal(str(row['unit_price']))


def _use(row, material):
    """Another size of conduit, with its own price from the price list."""
    for key in list(row):
        if key.startswith(('client_', 'catalog_', 'project_price')) or key in ('workspace_purchase_meters_per_unit', 'item_price_warning'):
            row.pop(key)
    known = wire_unit_length(material)
    each = known or (3 if material['unit'] == 'length' else None)
    price = material['unit_price']
    row.update(material_id=material['id'], preferred_material_id=material['id'], material_name=material['name'],
        purchase_meters_per_unit=each, price_revision_id=material.get('price_revision_id'), price_source=material.get('price_source', 'catalog'),
        unit_price=Decimal(str(price))/Decimal(str(each)) if price is not None and each else None, currency=material['currency'],
        line_total=None, pricing_state='missing_price' if price is None else 'purchase_unit_required')
    if not known and each:
        row.update(estimated=True, purchase_length_assumed=True)
    if row['unit_price'] is not None:
        row.update(line_total=row['quantity']*row['unit_price'],
            pricing_state='partial_measurement_priced' if row.get('missing_vertical_inputs') else 'priced')


def share_conduits(rows, pairs, catalog_for, table_for):
    """The rows with shared conduits counted once, and what was decided about the homeruns that run together.

    `catalog_for` gives the products and prices of a plan, `table_for` the numbers that count for it.
    """
    rules = {pair['wire_material_id']: pair for pair in pairs}
    wires = {path_scope(row): row for row in rows if row.get('material_kind') == 'wire'}
    runs, groups = {}, {}
    for index, row in enumerate(rows):
        run = row.pop('homerun', None)
        wire = wires.get(path_scope(row))
        if not run or row.get('material_kind') != 'conduit' or row['unit'] != 'meter' or not wire:
            continue
        if any(item.get(key) for item in (row, wire) for key in ('material_conflict', 'electrical_assignment_required', 'compatible_pair_missing')):
            continue
        runs[index] = dict(run, row=row, product=wire.get('material_id'),
            wires=wire.get('conductor_count') if is_single_conductor(*row_product_text(wire)) else 1)
        runs[index].update(total=path_from_panel(run)[0], rise=(run.get('tail') or {}).get('rise', 0.0))
        row['fitting_parts'] = conduit_parts(runs[index], 0.0, runs[index]['total'], run['drop_meters'])
        # Only for homeruns with the same wire, conduit, panel and height is there one number to look up.
        groups.setdefault((row.get('floor_plan_id'), row.get('page_id'), run['panel_id'], row.get('installation_method'), run['height'],
            wire.get('material_id'), row.get('material_id'), row.get('price_source')), []).append(index)
    decisions, extra, used_up = [], [], set()
    for (plan_id, *_), members in groups.items():
        together = {}
        for a, b in combinations(members, 2):
            metres = _together(runs[a], runs[b])
            if metres:
                together[a, b] = together[b, a] = metres
        close = [index for index in members if any((index, other) in together for other in members)]
        if not close:
            continue
        rule, catalog = rules.get(runs[close[0]]['product'], {}), catalog_for(plan_id)
        own = next((m for m in catalog if m['id'] == runs[close[0]]['row'].get('material_id')), None)
        limits = {float(entry['nominal_inches']): entry['max_wires'] for entry in table_for(plan_id).get(str(runs[close[0]]['product']), [])}
        guessed = bool(limits and rule.get('assumed'))
        conduits, allowed = conduit_choices(catalog), allowed_conduits(rule) if rule else set()

        def conduit_for(inside):
            counts = [runs[index]['wires'] for index in inside]
            return _fitting(own, sum(counts), limits, conduits, allowed) if own and limits and all(counts) else None
        # The longest common way first. A homerun that does not fit any more keeps its own conduit.
        sets = {index: (index,) for index in close}
        for a, b in sorted((pair for pair in together if pair[0] < pair[1]), key=lambda pair: (-together[pair], pair)):
            joined = tuple(sorted({*sets[a], *sets[b]}))
            if sets[a] != sets[b] and conduit_for(joined):
                for index in joined:
                    sets[index] = joined
        for members in sorted(set(sets.values())):
            if len(members) < 2:
                row = runs[members[0]]['row']
                decisions.append(dict(floor_plan_id=plan_id, path_ids=list(row['path_ids']), shared=False, estimated=guessed,
                    reason='no_wire' if runs[members[0]]['product'] is None else 'too_many' if limits else 'no_number'))
                continue
            conduits_used = []
            for index in members:
                run, row = runs[index], runs[index]['row']
                shared = max(together.get((index, other), 0.0) for other in members if other != index)
                left = row['horizontal_meters']-(shared-run['rise'])
                if left <= 1e-6:
                    used_up.add(index)
                run['before'] = dict(row)
                run['left'] = left
                row['fitting_parts'] = conduit_parts(run, shared, run['total'], 0.0) if left > 1e-6 else None
                _shorter(row, max(left, 0.0), row['vertical_meters']-run['drop_meters']-run['rise'])
            stretches = _stretches(members, together)
            for inside, (near, far) in stretches:
                first = runs[inside[0]]
                row = dict(first['before'], path_ids=sorted(identity for index in inside for identity in runs[index]['before']['path_ids']),
                    path_measurements=[m for index in inside for m in runs[index]['before'].get('path_measurements', [])],
                    missing_vertical_inputs=sorted({note for index in inside for note in runs[index]['before'].get('missing_vertical_inputs') or []}),
                    circuit_id=None, conductor_count=None, shared_conduit=True, conduit_fill_estimated=guessed,
                    conduit_wires=sum(runs[index]['wires'] for index in inside))
                for key in ('place_assumed', 'panel_height_assumed', 'height_assumed', 'estimated', 'trace_incomplete'):
                    row[key] = any(runs[index]['before'].get(key) for index in inside)
                row['name'] = f'Shared conduit — wiring path {row["path_ids"][0]}'
                # The last part before the panel also goes up or down to it, and between floors, once.
                rise = first['rise'] if near == 0 else 0.0
                _shorter(row, far-near-rise, first['drop_meters']+rise if near == 0 else 0.0)
                chosen = conduit_for(inside)
                row['fitting_parts'] = conduit_parts(first, near, far, first['drop_meters'])
                if any(runs[index]['total'] > far+1e-6 for index in inside):
                    # Where they meet: their own conduits, the shared ones from further away, and this one.
                    row['fitting_parts']['boxes'].append({_size(own), *(_size(conduit_for(part)) for part, (start, _) in stretches if set(part) < set(inside) and start >= far-1e-6)})
                if chosen['id'] != row.get('material_id'):
                    _use(row, chosen)
                extra.append(row)
                conduits_used.append(dict(material_id=chosen['id'], nominal_inches=_size(chosen), wires=row['conduit_wires'], meters=float(row['quantity'])))
            decisions.append(dict(floor_plan_id=plan_id, shared=True, estimated=guessed, conduits=conduits_used,
                path_ids=sorted(identity for index in members for identity in runs[index]['before']['path_ids'])))
    kept = {row.get('material_id') for index, row in enumerate(rows) if index not in used_up}
    # A price that was typed for a product needs a line with that product, also when nothing of it is left.
    return [row for index, row in enumerate(rows) if index not in used_up or row.get('material_id') not in kept]+extra, decisions
