"""Source-bound manual replacement drafts, never detector or training truth."""
from copy import deepcopy
import math


def _manual_replacement(document, key, prefix, extra=()):
    rows = document.get(key, [])
    manual = [row for row in rows if row['id'].startswith(prefix)]
    automatic = [row for row in rows if not row['id'].startswith(prefix)] + list(extra)
    return bool(automatic and manual
                and all(row['disposition'] == 'rejected' for row in automatic))


def has_manual_wiring_replacement(document):
    """Explicitly removing ALL automatic paths and adding manual paths is intent.

    Merely adding one wire must not disable the ordinary automatic workflow.
    Include rejected manual paths so deleting one never resurrects it.
    """
    return _manual_replacement(document or {}, 'observed_wiring', 'manual-wiring-',
                               (document or {}).get('generated_wiring', []))


def inherit_manual_reference(candidate, previous_candidate, previous_document):
    """Keep only complete manual replacements on the exact same source plane.

    Caller enforces floor-plan/page identity. Never reuse detector IDs, symbol
    anchors, approvals, scale, or inferred circuits across runs. Changed drawing
    regions fail closed even when they share the full-page coordinate plane.
    """
    if (candidate.provenance.source_sha256 != previous_candidate.provenance.source_sha256
            or candidate.payload.source_plane != previous_candidate.payload.source_plane
            or [(r.kind, r.bounds) for r in candidate.payload.regions if r.kind == 'plan_region']
            != [(r.kind, r.bounds) for r in previous_candidate.payload.regions if r.kind == 'plan_region']):
        return {}
    result = {}
    if has_manual_wiring_replacement(previous_document):
        result['observed_wiring'] = [dict(id=w.id, disposition='rejected',
            points=[p.model_dump() for p in w.points], completeness='partial',
            elevation_meters=None, line_style=w.line_style)
            for w in candidate.payload.observed_routes.segments]
        result['observed_wiring'] += deepcopy([w for w in previous_document['observed_wiring']
                                              if w['id'].startswith('manual-wiring-')])
        result['generated_wiring'] = []
    if _manual_replacement(previous_document, 'walls', 'manual-wall-'):
        result['walls'] = [dict(id=w.id, disposition='rejected',
            start=w.start.model_dump(), end=w.end.model_dump())
            for w in candidate.payload.walls.items]
        result['walls'] += deepcopy([w for w in previous_document['walls']
                                    if w['id'].startswith('manual-wall-')])
    return result


def _on_wall(points, wall, slack=.01):
    """Both ends of a door or window lie on the middle line of the wall."""
    a, b = wall['start'], wall['end']
    dx, dy = b['x'] - a['x'], b['y'] - a['y']
    length = math.hypot(dx, dy)
    return length > 0 and all(
        -slack <= ((p['x'] - a['x']) * dx + (p['y'] - a['y']) * dy) / length <= length + slack
        and abs((p['x'] - a['x']) * dy - (p['y'] - a['y']) * dx) / length <= slack for p in points[:2])


def _inherit_openings(candidate, previous_candidate, saved_openings):
    """Doors and windows someone added or answered. Unanswered suggestions come fresh from the new scan."""
    def place(item): return item.opening_type, *(float(value) for value in (item.start.x, item.start.y, item.end.x, item.end.y))
    previous = {item.id: item for item in getattr(previous_candidate.payload.openings, 'items', ())} if saved_openings else {}
    current = [(place(item), item.id) for item in candidate.payload.openings.items] if previous else []
    counter = max([int(item['id'][-4:]) for item in saved_openings if item['id'].startswith('manual-opening-')] or [0])
    result = []
    for saved in saved_openings:
        if saved['disposition'] == 'unresolved':
            continue
        row = deepcopy(saved)
        if not row['id'].startswith('manual-'):
            old = previous.get(row['id'])
            same = old and next((identity for spot, identity in current if _agree(spot, place(old), .5)), None)
            if not same:
                if row['disposition'] == 'rejected':
                    continue
                counter += 1
                if counter > 9999: raise ValueError('Draft identity limit exceeded')
                same = f'manual-opening-{counter:04d}'
            row['id'] = same
        result.append(row)
    return result


def _agree(one, other, slack):
    """The same evidence. Positions may differ by `slack` pixels, everything else must be equal."""
    if isinstance(one, dict) and isinstance(other, dict):
        return one.keys() == other.keys() and all(_agree(value, other[key], slack) for key, value in one.items())
    if isinstance(one, (list, tuple)) and isinstance(other, (list, tuple)):
        return len(one) == len(other) and all(_agree(a, b, slack) for a, b in zip(one, other))
    if isinstance(one, float) or isinstance(other, float):
        return isinstance(one, (int, float)) and isinstance(other, (int, float)) and abs(one - other) <= slack
    return one == other


def inherit_review_draft(candidate, previous_candidate, previous_document):
    """Rebase source-bound corrections by the same evidence, never nearest device.

    A new scan of the same drawing gives the same positions only to a fraction of
    a pixel. One symbol may shift by a small part of its own size.

    Raw candidates remain immutable and separately available. Unmatched human
    geometry is kept as manual draft geometry; it is not detector truth. No
    layout, circuit, measurement or dataset approval crosses the run boundary.
    """
    if (candidate.provenance.source_sha256 != previous_candidate.provenance.source_sha256
            or candidate.payload.source_plane != previous_candidate.payload.source_plane
            or [(r.kind, r.bounds) for r in candidate.payload.regions if r.kind == 'plan_region']
            != [(r.kind, r.bounds) for r in previous_candidate.payload.regions if r.kind == 'plan_region']):
        return {}
    fields = {'walls': ('start', 'end'), 'rooms': ('boundary',),
              'symbols': ('center',), 'observed_wiring': ('points',)}
    attached_symbols = {a['symbol_id'] for key in ('observed_wiring', 'generated_wiring')
        for w in previous_document.get(key, []) if w['disposition'] != 'rejected'
        for a in w.get('device_attachments', []) if w.get('disposition') != 'unresolved'
        or a.get('provenance') != 'source_supported_proposal'}
    mounted_walls = {s['mounting_wall_id'] for s in previous_document.get('symbols', [])
        if s.get('mounting_wall_id') and s['disposition'] != 'rejected'}
    # A wall that carries a door or window stays with it, like a wall with devices.
    openings = [o for o in previous_document.get('openings', []) if o['disposition'] in ('accepted', 'corrected', 'added')]
    mounted_walls |= {w['id'] for w in previous_document.get('walls', []) if w['disposition'] != 'rejected'
        and any(_on_wall(o['points'], w) for o in openings)}
    for wire in previous_document.get('generated_wiring', []):
        if wire.get('disposition') in ('corrected', 'added'):
            attached_symbols.add(wire['source_device_id'])
            if wire.get('target_kind') == 'device': attached_symbols.add(wire['target_id'])
    result, identities = {}, {}
    def rows(payload, key):
        return (payload.observed_routes.segments if key == 'observed_wiring'
                else getattr(payload, key).items)
    def evidence(item, key):
        value = item.model_dump(mode='json')
        signature = {field: value[field] for field in fields[key]}
        if key == 'symbols':
            signature['class_id'] = value.get('catalog_class_id')
            signature['legend_entry'] = (value.get('training_legend') or {}).get('legend_entry')
            signature['observed_label'] = value.get('observed_label')
        return signature
    def same_evidence(old, key, signatures, skip=()):
        """The places in the new scan that show what `old` showed."""
        if old is None: return []
        wanted = evidence(old, key)
        def matches(slack): return [i for i, value in enumerate(signatures) if i not in skip and _agree(value, wanted, slack)]
        found = matches(.5)
        if not found and key == 'symbols' and old.bounds:
            found = matches(min(old.bounds.width, old.bounds.height) / 4)
        return found
    for key in fields:
        if key not in previous_document:
            continue
        current, previous = list(rows(candidate.payload, key)), list(rows(previous_candidate.payload, key))
        lookup = {item.id: item for item in previous}
        signatures = [evidence(item, key) for item in current]
        defaults = []
        for item in current:
            value = item.model_dump(mode='json')
            row = {'id': item.id, 'disposition': 'unresolved',
                   **{field: value[field] for field in fields[key]}}
            if key == 'rooms': row['name'] = value.get('label')
            if key == 'walls' and value.get('estimated_thickness_pixels') is not None:
                row['estimated_thickness_pixels']=value['estimated_thickness_pixels']
            if key == 'symbols': row['symbol_legend_id'] = None
            if key == 'observed_wiring':
                row.update(completeness='partial', elevation_meters=None, line_style=value['line_style'])
            defaults.append(row)
        prefix = 'manual-wiring-' if key == 'observed_wiring' else f'manual-{key[:-1]}-'
        counter = max([int(row['id'][-4:]) for row in previous_document[key]
                       if row['id'].startswith(prefix)] or [0])
        claimed = set()
        for saved in previous_document[key]:
            # Unresolved unedited machine observations are fresh proposals, not
            # corrections. Explicit metadata/position changes still survive.
            old = lookup.get(saved['id'])
            edited = old is None or any(saved.get(f) != old.model_dump(mode='json').get(f) for f in fields[key])
            edited |= key == 'symbols' and (saved.get('symbol_legend_id') is not None or saved.get('custom_unit_price') is not None)
            edited |= key == 'symbols' and any(saved.get(f) is not None for f in ('mounting_height_meters', 'mounting_wall_id'))
            edited |= key == 'observed_wiring' and bool(saved.get('device_attachments') or
                saved.get('junction_attachments') or saved.get('circuit_id') or saved.get('auto_connect_disabled_endpoints') or saved.get('elevation_meters') is not None
                or saved.get('completeness', 'partial') != 'partial')
            if key == 'observed_wiring' and old is not None and saved['disposition']=='unresolved':
                attachments=saved.get('device_attachments', [])
                junctions=saved.get('junction_attachments',[])
                if ((attachments or junctions) and all(a.get('provenance')=='source_supported_proposal' for a in attachments)
                    and all(a.get('source_candidate_run_id') for a in junctions)
                    and not saved.get('auto_connect_disabled_endpoints') and saved.get('elevation_meters') is None
                    and not saved.get('circuit_id')
                    and saved.get('completeness','partial')=='partial'):
                    from app.routing.endpoint_connections import apply_source_contacts
                    baseline=apply_source_contacts(previous_candidate,{'observed_wiring':[dict(
                        id=old.id,disposition='unresolved',points=[p.model_dump() for p in old.points])]},
                        preserve_source=all(a.get('geometry_version')=='source_preserving_v1' for a in attachments))
                    if baseline['observed_wiring'][0]['points']==saved['points']:
                        edited=False # Machine proposals are not human corrections.
            edited |= (key == 'symbols' and saved['id'] in attached_symbols) or (key == 'walls' and saved['id'] in mounted_walls)
            if key=='walls' and saved.get('estimated_thickness_pixels') is not None and old is not None:
                edited |= saved['estimated_thickness_pixels']!=old.estimated_thickness_pixels
            # Unfinished editing defaulted AI walls to accepted without a human
            # approval. Regenerate those untouched snapshots in NEW proposals.
            unchanged_wall_snapshot=(key=='walls' and saved['disposition']=='accepted'
                and not previous_document.get('approved_for_layout')
                and not previous_document.get('review_complete'))
            if (saved['disposition']=='unresolved' or unchanged_wall_snapshot) and not edited:
                matches = same_evidence(old, key, signatures)
                if len(matches) == 1:
                    identities[saved['id']] = current[matches[0]].id
                continue
            matches = same_evidence(old, key, signatures, claimed)
            row = deepcopy(saved)
            if len(matches) == 1:
                index = matches[0]; claimed.add(index)
                row['id'] = current[index].id
                defaults[index] = row
            else:
                if not row['id'].startswith(prefix):
                    counter += 1
                    if counter > 9999: raise ValueError('Draft identity limit exceeded')
                    row['id'] = f'{prefix}{counter:04d}'
                defaults.append(row)
            identities[saved['id']] = row['id']
        result[key] = defaults
    # Complete replacement intent also suppresses new alternatives, including
    # when a fresh scan produces no observed traces at all.
    result.update(inherit_manual_reference(candidate, previous_candidate, previous_document))
    result.setdefault('generated_wiring', [])
    for saved in previous_document.get('generated_wiring', []):
        if saved['disposition'] not in ('corrected', 'added', 'rejected'):
            continue
        source, target = identities.get(saved['source_device_id']), identities.get(saved['target_id'])
        if source and target:
            result['generated_wiring'].append({**deepcopy(saved), 'source_device_id': source, 'target_id': target})
    for key in ('observed_wiring', 'generated_wiring'):
        for wire in result.get(key, []):
            if 'device_attachments' in wire:
                wire['device_attachments'] = [{**attachment, 'symbol_id': identities[attachment['symbol_id']]}
                    for attachment in wire['device_attachments'] if attachment['symbol_id'] in identities]
    if previous_document.get('openings'):
        result['openings'] = _inherit_openings(candidate, previous_candidate, previous_document['openings'])
    if previous_document.get('proposed_symbols'):
        # Suggested devices wait for the same answer. Their numbers go behind those the new scan gave out.
        last = max([int(row['id'][-4:]) for key in ('symbols', 'proposed_symbols')
                    for row in result.get(key, previous_document[key]) if row['id'].startswith('manual-symbol-')])
        taken = {row['id'] for row in result.get('symbols', [])}
        result['proposed_symbols'] = []
        for saved in previous_document['proposed_symbols']:
            identity = saved['id']
            if identity in taken:
                last += 1
                if last > 9999: raise ValueError('Draft identity limit exceeded')
                identity = f'manual-symbol-{last:04d}'
            result['proposed_symbols'].append({**deepcopy(saved), 'id': identity})
    if previous_document.get('furniture'):  # A Designer placed it, so a new scan can't change it.
        result['furniture'] = deepcopy(previous_document['furniture'])
    for symbol in result.get('symbols', []):
        if symbol.get('mounting_wall_id'):
            symbol['mounting_wall_id'] = identities.get(symbol['mounting_wall_id'])
    return result
