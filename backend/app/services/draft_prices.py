"""Puts catalog prices on the rows of a draft bill of materials."""
from decimal import Decimal, ROUND_HALF_UP
import re


def material_key(name):
    # Only presentation normalization, never remove ratings, dimensions or brands.
    name = re.sub(r'\s*\[(?:pdf-[^\]]+|sheet-\d+:L[\w-]+|u:[\w-]+)\]\s*$', '', name or '')
    return ' '.join(re.findall(r'[a-z0-9]+', name.casefold()))


def decimal_quantities(rows):
    """Planning item quantities are Decimal, so JSON always carries decimal strings.

    Most rows already are (measured paths, split or bound device rows). A device row
    that split_devices passes through unchanged and apply_prices does not expand would
    otherwise keep a plain int, so the field's JSON type would depend on pricing state.
    """
    for row in rows:
        quantity = row.get('quantity')
        if quantity is not None and not isinstance(quantity, Decimal):
            row['quantity'] = Decimal(str(quantity))
    return rows


def price_rows(rows, materials, *, canvas_preview=False, device_defaults=True):
    """Exact identities first, then explicitly configured compatible device defaults."""
    index = {}
    for material in materials:
        index.setdefault(material_key(material['name']), []).append(material)
    totals = {}
    for row in rows:
        row.update(material_id=None, material_name=None, unit_price=None, currency=None, line_total=None,
                   price_revision_id=None, price_source=None, project_price_version_id=None,
                   project_price_row_id=None, pricing_state='material_not_found')
        # Price only known lengths. Missing drops remain explicit and are not
        # silently counted as zero or presented as a complete estimate.
        matches = [m for m in materials if m['id'] == row['preferred_material_id']] if row.get('preferred_material_id') else index.get(material_key(row['name']), [])
        if not matches and device_defaults:
            from app.services.material_assembly_service import choose_default
            default=choose_default(row,materials)
            if default:
                matches=[default]
                row.update(assembly_id=default['id'],assembly=default['assembly'],default_brand_used=True)
                if default['assembly'].get('assumed'): row['estimated']=True
                if default['assembly'].get('scope_complete') is False: row['assembly_scope_incomplete']=True
                row['basis'] += ' Admin-configured device assembly for unspecified brand. '+default['assembly']['scope']+' Shipping excluded.'
        if len(matches) == 1:
            row.update(material_id=matches[0]['id'], material_name=matches[0]['name'])
        factor = row.get('wire_meters_per_unit') if row.get('material_kind') == 'wire' else row.get('purchase_meters_per_unit')
        if row['kind'] == 'path' and row['unit'] == 'meter' and len(matches) == 1 and factor:
            material = dict(matches[0])
            material.update(unit='meter',unit_price=Decimal(str(material['unit_price'])) / Decimal(str(factor))
                if material['unit_price'] is not None else None)
            matches = [material]
        if row.get('electrical_assignment_required'):
            row['pricing_state']='electrical_assignment_required'
        elif row.get('material_conflict'):
            row['pricing_state'] = 'network_material_review_required'
        elif row['kind'] == 'device' and row.get('class_id') is None:
            row['pricing_state'] = 'classification_required'
        elif row['unit'] == 'source pixel':
            row['pricing_state'] = 'scale_required'
        elif len(matches) > 1:
            row['pricing_state'] = 'ambiguous_material'
        elif len(matches) == 1:
            material = matches[0]
            row.update(material_id=material['id'], material_name=material['name'],
                price_source=material.get('price_source', 'catalog'),
                project_price_version_id=material.get('project_price_version_id'),
                project_price_row_id=material.get('project_price_row_id'))
            if material['unit'] != row['unit'] and not (row['unit']=='piece' and material['unit']=='unit'):
                row['pricing_state'] = 'purchase_unit_required'
            elif material['unit_price'] is None:
                row['pricing_state'] = material.get('price_unavailable_reason') or 'missing_price'
            else:
                row.update(pricing_state='priced', unit_price=material['unit_price'], currency=material['currency'],
                           price_revision_id=material['price_revision_id'])
                row['line_total'] = Decimal(str(row['quantity'])) * Decimal(str(material['unit_price']))
                totals[material['currency']] = totals.get(material['currency'], Decimal(0)) + row['line_total']
        custom = row.get('custom_unit_price') if row['kind'] == 'device' else row.get('custom_wire_price_per_meter') if row.get('material_kind') == 'wire' and row['unit'] == 'meter' else None
        if custom is not None and not row.get('material_conflict'):
            amount = Decimal(str(custom))
            if not amount.is_finite() or not 0 <= amount <= 1_000_000_000:
                raise ValueError('Invalid custom device price.')
            amount = amount.quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
            if row['line_total'] is not None:
                totals[row['currency']] -= row['line_total']
            row.update(pricing_state='custom_priced', unit_price=amount, currency='PHP',
                       price_revision_id=None, price_source='custom', project_price_version_id=None,
                       project_price_row_id=None,
                       line_total=Decimal(str(row['quantity'])) * amount,
                       basis=row['basis'] + ((' User-entered PHP price per device in this unsaved canvas preview.' if canvas_preview else ' User-entered PHP price per device, saved in draft review.') if row['kind'] == 'device' else ' User-entered PHP price per wire metre for this draft calculation.') + ' Not an Admin catalog price.')
            totals['PHP'] = totals.get('PHP', Decimal(0)) + row['line_total']
        if row.get('missing_vertical_inputs') and row['line_total'] is not None:
            row['pricing_state'] = 'partial_measurement_priced'
    return dict(items=rows, priced_subtotals=totals, unpriced_items=sum(r['line_total'] is None for r in rows),
                basis=[
                    'Devices: count active canvas symbols, including unsaved edits; no review or approval is written.' if canvas_preview else 'Devices: count active saved symbols, including unresolved draft detections; exclude removed items and circuit notations.',
                    'Paths: unique centerline spans within explicit junction-connected material/installation groups. Independent paths remain separate. Saved calibration takes precedence; otherwise a scaled PDF uses physical source-page dimensions and the drawing ratio. Standalone images require a known distance. Display paper and 3D spacing do not change lengths.',
                    'Costs: quantity × current database unit price imported by Admin from Excel, unless explicitly overridden by a saved draft device price or calculator-only wire PHP/metre price. Catalog prices are unchanged.',
                    'Attached drops/rises use saved elevations only. Missing drop measurements are flagged and excluded; illustrative 3D offsets, cable gauge, conductor count and allowances are not inferred. Subtotals exclude unpriced items.',
                    'Read-only planning BOM; no per-item confirmation, layout approval or training approval is created. Saved estimate prices remain fixed.'
                ])
