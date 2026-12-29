"""Counts devices and measures wires and conduits on a plan."""
from decimal import Decimal, ROUND_HALF_UP
import math
import re

from app.geometry.path_lengths import unique_paths_length
from app.geometry.wire_network import takeoff_path_groups
from app.geometry.device_mounting import VED_CENTER_HEIGHTS, connection_height, is_power_panel, resolved_mounting
from app.services.layout_materials import route_device_layout
from app.services.draft_prices import material_key


def _assumed_panel(symbol):
    return symbol.get('mounting_height_source') == 'ved_default' and is_power_panel(symbol.get('class_name') or symbol.get('name'))


def reach_other_floor(wire, others, floor_elevation, service_height):
    """What the panel's floor adds to a homerun: (its part, metres between the floors, metres to the panel), or None."""
    from app.services.other_floor_wiring import between_floors
    part = (others or {}).get(wire.get('source_device_id'), {})
    end, spot = wire['points'][-1], part.get('center')
    if spot and math.dist((end['x'], end['y']), (spot['x'], spot['y'])) > .5:
        return None  # It does not reach the place where it goes through.
    height = wire.get('height_above_floor_meters')
    if height is None and wire.get('elevation_meters') is not None:
        height = None if floor_elevation is None else wire['elevation_meters']-floor_elevation
    elif height is None:
        height = 0 if wire.get('installation_method') == 'concealed_under_floor' else service_height
    return None if part.get('state') != 'ok' or height is None else (part, *between_floors(part, height))


def _homerun(group, symbols, vertical_of, beyond):
    """What the shared conduits need to know about a counted homerun that ends at its panel, or None."""
    wire = group[0]
    if len(group) != 1 or wire['origin'] != 'generated' or wire.get('target_kind') not in ('device', 'other_floor'):
        return None
    mark = symbols.get(wire.get('source_device_id'), {})
    if not re.search(r'home.?run', mark.get('class_name') or mark.get('name') or '', re.I):
        return None
    if wire['target_kind'] == 'other_floor':
        part, rise, drop = beyond[wire['id']]
        return dict(panel_id=(part['key'], wire['points'][-1]['x'], wire['points'][-1]['y']), points=wire['points'], drop_meters=drop,
            tail=dict(horizontal=part['horizontal_meters'], rise=rise, turns=part['turns']), separate=bool(wire.get('conduit_separate')),
            height=(wire.get('height_above_floor_meters'), wire.get('elevation_meters')))
    last = len(wire['points'])-1
    ends = [a for a in wire.get('device_attachments', []) if a['point_index'] in (0, last)
            and is_power_panel((panel := symbols.get(a['symbol_id'], {})).get('class_name') or panel.get('name'))]
    if len(ends) != 1:
        return None
    return dict(panel_id=ends[0]['symbol_id'], points=wire['points'] if ends[0]['point_index'] else wire['points'][::-1],
        drop_meters=vertical_of(dict(wire, device_attachments=ends)), separate=bool(wire.get('conduit_separate')),
        height=(wire.get('height_above_floor_meters'), wire.get('elevation_meters')))


def _wire_vertical(wire, symbols, scale, floor_elevation, service_height, automatic, seen, *, issues=None):
    vertical, missing, assumed = 0, [], bool(wire.get('connection_height_assumed'))
    for attachment in wire.get('device_attachments', []):
        symbol = symbols.get(attachment['symbol_id'])
        if symbol is None:
            missing.append('attached device unavailable')
            continue
        if re.search(r'home.?run|circuit.*notation',symbol.get('class_name') or symbol.get('name') or '',re.I):
            continue  # A route annotation has no mounting height or vertical drop.
        height, service = connection_height(symbol), wire.get('elevation_meters')
        relative = wire.get('height_above_floor_meters')
        inherited = relative is None and service is None and (wire.get('installation_method') == 'concealed_in_ceiling' if automatic else wire.get('installation_method') != 'concealed_under_floor')
        if inherited:
            relative = service_height
        if relative is None and service is None and wire.get('installation_method')=='concealed_under_floor':
            relative=0
            assumed=True
        required = [('plan scale', scale), ('device mounting height', height)]
        if relative is None:
            required.extend([('floor elevation', floor_elevation), ('wire elevation', service)])
        absent = [name for name, value in required if value is None]
        if wire.get('assignment_state') == 'unresolved':
            absent.append('electrical assignment')
        if absent:
            missing.append(f"{symbol['id']}: save {', '.join(absent)} for the connected drop/rise")
            if issues is not None:
                for kind,needed in [('scale',scale is None),('device-height',height is None),
                        ('wire-height',relative is None and (floor_elevation is None or service is None)),
                        ('wiring',wire.get('assignment_state')=='unresolved')]:
                    if needed:issues.append(dict(kind=kind,path_id=wire['id'],symbol_id=symbol['id'],
                        device_name=symbol.get('class_name') or symbol.get('name') or 'Device'))
            continue
        assumed = assumed or automatic and (inherited or symbol.get('mounting_height_source') in ('ved_default', 'ved_automatic')) or _assumed_panel(symbol)
        key = (symbol['id'], attachment.get('terminal_id'), relative if relative is not None else service - floor_elevation)
        if key not in seen:
            vertical += abs(relative - height) if relative is not None else abs(service - (floor_elevation + height))
            seen.add(key)
    return vertical, missing, assumed


def document_takeoff(document, *, scale=None, floor_elevation=None, mounting_defaults=None,service_height_above_floor=None,automatic_heights=False,assume_connections=False,other_floors=None):
    """Count unresolved as draft, exclude deletions/notations; measure source paths."""
    if scale is not None and (not math.isfinite(scale) or scale <= 0):
        raise ValueError('Invalid draft scale.')
    if assume_connections:
        from app.services.connection_estimates import apply_connection_estimates
        prepared=apply_connection_estimates(document,ceiling_height=service_height_above_floor if service_height_above_floor is not None else 3,
            panel_height=(mounting_defaults or {}).get('panel', VED_CENTER_HEIGHTS['panel']))
        arguments=dict(scale=scale,floor_elevation=floor_elevation,mounting_defaults=mounting_defaults,
            service_height_above_floor=service_height_above_floor,automatic_heights=automatic_heights,other_floors=other_floors)
        return document_takeoff(prepared,**arguments)
    groups, seen = {}, set()
    for symbol in document.get('symbols', []):
        if symbol['id'] in seen:
            raise ValueError('Duplicate draft symbol identity.')
        seen.add(symbol['id'])
        name = symbol.get('class_name') or 'Unclassified device'
        if symbol.get('disposition') == 'rejected' or re.search(r'home.?run|circuit.*notation|raceway conduit', name, re.I):
            continue
        custom_price = symbol.get('custom_unit_price')
        key = (symbol.get('class_id'), name, custom_price)
        row = groups.setdefault(key, dict(kind='device', name=name, class_id=key[0],
            quantity=0, unit='piece', symbol_ids=[], custom_unit_price=custom_price,
            basis='One unit per active symbol; draft detections are not verified.'))
        row['quantity'] += 1
        row['symbol_ids'].append(symbol['id'])
    rows = list(groups.values())
    symbols = {s['id']: resolved_mounting(s,defaults=mounting_defaults) for s in document.get('symbols', []) if s.get('disposition') != 'rejected'}
    for group in takeoff_path_groups(document):
        drops = set()  # Only this explicitly connected physical group shares drops.
        wire = group[0]
        length = unique_paths_length([w['points'] for w in group])
        if not math.isfinite(length) or length <= 0:
            raise ValueError('Invalid draft path length.')
        unassigned = any(w.get('assignment_state')=='unresolved' for w in group)
        # A homerun to another floor is measured as a whole, or not at all: a part of it would look like a price.
        beyond = {w['id']:reach_other_floor(w, other_floors, floor_elevation, service_height_above_floor) for w in group if w.get('target_kind')=='other_floor'}
        measured = scale is not None and not unassigned and None not in beyond.values()
        vertical, missing, height_assumed = 0, [], False
        path_measurements,measurement_issues = [],[]
        if None in beyond.values():
            measurement_issues += [dict(kind='other-floor',path_id=w['id'],symbol_id=w['source_device_id'],device_name='Homerun') for w in group if w['id'] in beyond and not beyond[w['id']]]
        for member in group:
            value, absent, assumed = _wire_vertical(member, symbols, scale, floor_elevation, service_height_above_floor, automatic_heights, drops,issues=measurement_issues)
            vertical += value; missing.extend(absent); height_assumed = height_assumed or assumed
            own_vertical, own_missing, _ = _wire_vertical(member, symbols, scale, floor_elevation, service_height_above_floor, automatic_heights, set())
            own_horizontal = unique_paths_length([member['points']]) / scale if measured else None
            if measured and member['id'] in beyond:
                part, rise, drop = beyond[member['id']]
                own_horizontal += part['horizontal_meters']; own_vertical += rise+drop; vertical += rise+drop
            path_measurements.append(dict(id=member['id'], horizontal_meters=own_horizontal,
                vertical_meters=own_vertical if measured else None,
                total_meters=round(own_horizontal + own_vertical, 4) if measured else None,
                incomplete=bool(own_missing or member.get('completeness') != 'complete')))
        horizontal = length / scale + sum(part['horizontal_meters'] for part, *_ in beyond.values()) if measured else None
        # Nobody said where it runs, or how high the panel is. The list marks its length as estimated.
        place_assumed = any(w.get('place_assumed') for w in group) or bool(beyond) and measured
        panel_assumed = measured and (any(_assumed_panel(symbols.get(a['symbol_id'], {})) for w in group for a in w.get('device_attachments', []))
            or any(part['panel_height_assumed'] for part, *_ in beyond.values()))
        quantity = Decimal(str(horizontal + vertical if measured else length)).quantize(Decimal('.0001'), rounding=ROUND_HALF_UP)
        homerun = _homerun(group, symbols, lambda part: _wire_vertical(part, symbols, scale, floor_elevation,
            service_height_above_floor, automatic_heights, set())[0], beyond) if measured else None
        rows.append(dict(kind='path', name='Wiring network — conflicting material mappings' if wire.get('takeoff_material_conflict') else wire.get('wiring_legend_name') or 'Wiring path — type not specified',
            connected_layout_categories=sorted({category for member in group for attachment in member.get('device_attachments',[]) if (category:=route_device_layout(symbols.get(attachment['symbol_id'],{}).get('class_name','')))}),
            material_conflict=bool(wire.get('takeoff_material_conflict')),
            electrical_assignment_required=unassigned,
            unresolved_path_ids=[w['id'] for w in group if w.get('assignment_state')=='unresolved'],
            path_id=wire['id'], path_ids=[w['id'] for w in group], circuit_id=wire.get('circuit_id'),
            path_measurements=path_measurements,
            installation_method=wire.get('installation_method', 'unknown'), origin=wire['origin'],
            quantity=quantity, unit='meter' if measured else 'source pixel',
            horizontal_meters=horizontal, vertical_meters=vertical if measured else None,
            conductor_count=wire.get('conductor_count'),
            **({'homerun': dict(homerun, scale=scale)} if homerun else {}),
            **({'other_floor':True} if beyond else {}),
            height_assumed=height_assumed,place_assumed=place_assumed,panel_height_assumed=panel_assumed,
            estimated=height_assumed or place_assumed or any(w.get('connection_assumed') for w in group),
            connection_assumed=any(w.get('connection_assumed') for w in group),
            trace_incomplete=any((w.get('completeness')!='complete' or w.get('source_evidence_required')) and not w.get('connection_assumed') for w in group),
            missing_vertical_inputs=missing,measurement_issues=measurement_issues,
            basis=('Geometric alternative: electrical assignment and service level unresolved. Source pixels only; excluded from measured/purchase takeoff. ' if unassigned else '')+'Unique collinear centerline spans within this explicit junction-connected network and material/installation group / source pixels per meter + attached device drops/rises from saved absolute wire elevation minus (floor elevation + device mounting height). Separate or merely same-named circuits are not merged. Shared device drops at the same service elevation counted once. No inferred conductors, waste or display offsets.'
                + (' INCOMPLETE: unmeasured drops/rises excluded.' if missing else '')))
    return rows


def name_draft_symbols(document, candidate, legends):
    """Use exact catalog identities for planning, never persist a review mapping."""
    predicted = {s.id:s for s in candidate.payload.symbols.items}
    for symbol in document['symbols']:
        legend = legends.get(symbol.get('symbol_legend_id'))
        prediction = predicted.get(symbol['id'])
        training = (prediction.training_legend if prediction and
            candidate.provenance.model_release_id == 'development_multiclass56_yolo' else None)
        # A model index is NOT a database primary key. Drawing-specific identity
        # and the complete legend description must both match, without fuzzing.
        if not legend and not symbol.get('symbol_legend_id') and prediction:
            matches = [l for l in legends.values() if l.class_id == prediction.catalog_class_id] if prediction.catalog_class_id else []
            if not matches and training:
                name = f'{training.name} [{training.legend_entry}]'
                matches = [l for l in legends.values() if l.name == name]
            if not matches and prediction.observed_label:
                matches = [l for l in legends.values() if material_key(l.name)==material_key(prediction.observed_label)]
            legend = matches[0] if len(matches) == 1 else None
        name = legend.name if legend else training.name if training else prediction.observed_label if prediction else None
        symbol.update(class_id=legend.class_id if legend else None, class_name=name)


def saved_circuit_takeoff(session, user, project_id, rows, materials, *, scope_floors=None):
    """Reuse saved explicit purchase mappings only for the SAME current route."""
    from app.repositories.estimate_repository import list_estimates, source
    from app.services.material_quantity_service import retrieve_route_material_lengths
    records = list_estimates(session, project_id)
    if not records:
        return
    snapshot = source(session, records[0].id)
    if not snapshot:
        return
    configuration = snapshot.snapshot.get('configuration', {})
    count = configuration.get('conductor_count')
    if type(count) is not int or count < 1:
        return
    try:
        measured = retrieve_route_material_lengths(session, current_user=user, project_id=project_id, conductor_count=count)
    except ValueError:
        return
    if measured['route_version_id'] != snapshot.snapshot.get('route_version_id'):
        return
    bindings = {r['class_id']:r for r in configuration.get('components', [])}
    catalog_by_id = {m['id']:m for m in materials}
    for row in rows:
        binding = bindings.get(row.get('class_id'))
        if row.get('canonical') and row.get('floor_id') in {int(k) for k in measured['layout_versions']} and binding and binding['material_id'] in catalog_by_id:
            row.update(preferred_material_id=binding['material_id'],
                quantity=Decimal(str(row['quantity']))*Decimal(str(binding['units_per_symbol'])),
                unit=catalog_by_id[binding['material_id']]['unit'],
                basis='Canonical device count × saved material units per symbol for the current route.')
    if scope_floors is not None and not {int(k) for k in measured['layout_versions']} <= scope_floors:
        return True  # Aggregate multi-floor quantities cannot be allocated by guess.
    for kind, length in [('conduit', measured['lengths'].conduit_meters), ('wire', measured['lengths'].wire_meters)]:
        identity = configuration.get(f'{kind}_material_id')
        material = catalog_by_id.get(identity)
        factor = configuration.get(f'{kind}_meters_per_unit')
        if material and length is not None and (material['unit']=='meter' or factor):
            quantity=(Decimal(str(length))/Decimal(str(factor or 1))).quantize(Decimal('.0001'), rounding=ROUND_HALF_UP)
            rows.append(dict(kind='path', name=material['name'], preferred_material_id=identity,
                quantity=quantity, unit=material['unit'], material_kind=kind,
                saved_route_version_id=measured['route_version_id'],
                floor_id=int(next(iter(measured['layout_versions']))) if len(measured['layout_versions']) == 1 else None,
                basis=f'Saved route #{measured["route_version_id"]}: {length} {kind} meters / {factor or 1} meters per purchase unit. '
                      f'Saved conductor count {count}; no added allowance.'))
    return True
