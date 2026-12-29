"""The planning bill of materials of a project: takeoff, products and prices together."""
from copy import deepcopy
from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import func, select

from app.models import FloorPlan, FloorPlanInterpretationRun, ProjectFloor, SymbolLegend
from app.repositories.floor_plan_lifecycle_repository import active_floor_plan
from app.repositories import material_catalog_repository as catalog, material_price_repository as prices
from app.repositories.analysis_settings_repository import latest_scales, latest_elevation
from app.routing.endpoint_connections import connect_touching_endpoints
from app.repositories.floor_plan_interpretation_repository import find_latest_review, find_latest_previous_review
from app.services.interpretation_records import _candidate, _review_document
from app.services.wiring_legend_service import annotate_wiring
from app.ai.floor_plan_interpretation.reviewed_reference import inherit_review_draft
from app.services.paper_scale import paper_dimensions
from app.services.wire_conduit_choices import (
    conduit_choices, product_brand, wire_choices, wire_unit_length, apply_wire_choice,
)
from app.services.draft_takeoff import document_takeoff, name_draft_symbols, saved_circuit_takeoff
from app.services.draft_prices import decimal_quantities, price_rows


def validate_preview(session, user, floor_plan_id, processing_job_id, payload):
    """Validate an ephemeral canvas snapshot without writing a review or approval."""
    from app.services.interpretation_records import _authorized_run
    if floor_plan_id is None or processing_job_id is None or payload.review_complete or payload.approved_for_layout or payload.dataset_approval:
        raise ValueError('A canvas preview requires one analysis and cannot grant approval.')
    run = _authorized_run(session, current_user=user, floor_plan_id=floor_plan_id,
                          processing_job_id=processing_job_id, write=False)
    if payload.candidate_run_id != run.candidate_run_id:
        raise ValueError('Canvas source does not match the analysis.')
    plane = _candidate(run).payload.source_plane
    for items in (payload.walls, payload.rooms, payload.symbols, [*payload.observed_wiring, *payload.generated_wiring]):
        if len({item.id for item in items}) != len(items):
            raise ValueError('Duplicate canvas identity.')
    symbols = {symbol.id:symbol for symbol in payload.symbols if symbol.disposition != 'rejected'}
    points = [s.center for s in payload.symbols]
    points += [s.homerun_other_floor.center for s in payload.symbols if s.homerun_other_floor]
    points += [p for wall in payload.walls for p in (wall.start,wall.end)]
    points += [p for room in payload.rooms for p in room.boundary]
    for wire in [*payload.observed_wiring,*payload.generated_wiring]:
        points.extend(wire.points)
        if wire.disposition == 'rejected':
            continue
        for attachment in wire.device_attachments:
            target = symbols.get(attachment.symbol_id)
            if target is None or wire.points[attachment.point_index] != target.center:
                raise ValueError('Invalid canvas connection.')
    if any(p.x > plane.width_pixels or p.y > plane.height_pixels for p in points):
        raise ValueError('Canvas geometry leaves its source page.')


def plan_order(rows):
    """Each row's plan once: the saved route (no plan) first, then plans in row order.

    A plain set would order the bill by plan id, so the same bill could list its rows differently."""
    return sorted(dict.fromkeys(row.get('floor_plan_id') for row in rows), key=lambda plan_id: plan_id is not None)


def planning_bom(session, user, project_id, *, components, layouts, floor_plan_id=None, processing_job_id=None,
                 conduit_material_id=None, wire_material_id=None, paper_size=None,
                 custom_width_mm=None, custom_height_mm=None, wire_meters_per_unit=None, wire_price_per_meter=None,
                 conduit_price_per_meter=None, scale_denominator=None,
                 draft_preview=None, device_materials=None, purchase_pricing=None, saved_version=None):
    """`saved_version` is the saved plan that `draft_preview` was made from, when it is no plan on screen."""
    dimensions = paper_dimensions(paper_size, custom_width_mm, custom_height_mm) if paper_size else None
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    materials = []
    for material in catalog.catalog(session):
        if not material.is_active:
            continue
        price = prices.latest_price(session, material.id, at=now)
        usable = price is not None and price.unit == material.unit
        materials.append(dict(id=material.id, code=material.code, name=material.name, unit=material.unit, category=material.category,
            unit_price=price.unit_price if usable else None, currency=price.currency if usable else None,
            price_revision_id=price.id if usable else None))
    from app.services.project_pricing_service import current_catalog_prices
    from app.services.material_assembly_service import annotate_catalog
    materials=annotate_catalog(session,materials)
    approved_materials=[dict(m) for m in materials]
    if conduit_material_id is not None and not any(m['id']==conduit_material_id for m in conduit_choices(approved_materials)):
        # Restores the check apply_conduit_choice made before 60fb8a4: an explicit
        # draft conduit must be an active, priced conduit product (wire is checked
        # by apply_wire_choice below).
        raise ValueError('Choose an active priced conduit material.')
    from app.services.application_defaults_service import effective as shared_defaults
    from app.services.wiring_material_pairing import pair_rows, purchase_quantities, purchase_prices,fill_planning_conductor_counts
    defaults=shared_defaults(session)
    pair_rules=defaults['wire_conduit_pairs']
    from app.services.layout_materials import project_layout,default_wire,wire_allowed,device_allowed,device_layout,layout_values
    project_layout_type=project_layout(session,project_id)
    from app.repositories.item_price_repository import current as current_choices
    from app.services.material_selection_service import resolve as resolve_choices
    saved_choices=current_choices(session,project_id)
    choice_document=saved_choices.document if saved_choices else {}
    explicit={k:v for k,v in dict(wire=str(wire_material_id) if wire_material_id else None,
        conduit=str(conduit_material_id) if conduit_material_id else None,wireMetersPerUnit=wire_meters_per_unit,
        wirePricePerMeter=wire_price_per_meter,deviceMaterials=device_materials,purchasePricing=purchase_pricing).items() if v is not None}
    def context_for(plan_id):
        value={**resolve_choices(choice_document,plan_id),**explicit}
        from app.services.plan_material_setup import plan_layout
        value['layoutType']=plan_layout(session,plan_id,choice_document) or value.get('layoutType') or project_layout_type
        selected=next((m for m in approved_materials if str(m['id'])==str(value.get('wire'))),None)
        if value['layoutType'] and (not selected or not wire_allowed(selected,value['layoutType'])):
            candidate=default_wire(defaults,value['layoutType'])
            available=next((m for m in approved_materials if m['id']==candidate and wire_allowed(m,value['layoutType'])),None)
            value.update(wire=available['id'] if available else None,conduit=None,purchasePricing={},wireMetersPerUnit=None,wirePricePerMeter=None)
            if available:
                from app.services.plan_material_setup import snapshot
                value['automaticDefaults']=snapshot(session,value['layoutType'])['automaticDefaults']
        return dict(value,wire=int(value['wire']) if value.get('wire') else None,
            conduit=int(value['conduit']) if value.get('conduit') else None)
    effective_choice=context_for(floor_plan_id)
    wire_material_id=effective_choice['wire']
    conduit_material_id=effective_choice['conduit']
    for material in approved_materials:
        rule=next((p for p in pair_rules if p['wire_material_id']==material['id'] or p['conduit_material_id']==material['id']),None)
        if rule:
            material['meters_per_unit']=rule['wire_meters_per_unit'] if rule['wire_material_id']==material['id'] else rule['conduit_meters_per_unit']
    materials, project_pricing = current_catalog_prices(session, user, project_id, materials)
    # Client prices take priority, but absent client rows do not hide VED products.
    approved_by_id={m['id']:m for m in approved_materials}
    materials=[dict(approved_by_id[m['id']],price_source='catalog')
        if m.get('price_unavailable_reason')=='missing_project_material_price' else m for m in materials]
    def scoped_catalog(choice):
        automatic=(choice.get('automaticDefaults') or {}).get('wire_material_id')==choice['wire']
        explicit_wire=None if automatic else choice['wire']
        return [approved_by_id[m['id']] if m['id'] in (explicit_wire,choice['conduit']) else m for m in materials]
    eligible_layouts = [] if draft_preview is not None else [l for l in layouts if floor_plan_id is None or l['floor_plan_id'] == floor_plan_id]
    verified_floors = {l['floor_id'] for l in eligible_layouts}
    rows = [dict(kind='device', name=r['name'], class_id=r['class_id'], quantity=r['quantity'], unit='piece',
        floor_id=r['floor_id'], floor_plan_id=next(l['floor_plan_id'] for l in eligible_layouts if l['floor_id'] == r['floor_id']),
        symbol_ids=r['symbol_ids'], canonical=True, basis='Current saved canonical layout; one unit per symbol.')
        for r in components if r['floor_id'] in verified_floors]
    from app.geometry.canonical import canonical_geometry_from_dict
    from app.geometry.canonical_takeoff import canonical_path_rows
    from app.models import LayoutVersion
    from app.services.canonical_extension_storage import retrieve_canonical_extension
    for layout in eligible_layouts:
        saved = session.get(LayoutVersion, layout['layout_version_id'])
        geometry = canonical_geometry_from_dict(saved.geometry_document)
        extension = retrieve_canonical_extension(saved.id, geometry)
        rows.extend(dict(row,floor_id=layout['floor_id'],floor_plan_id=layout['floor_plan_id'],canonical=True)
                    for row in canonical_path_rows(geometry, extension))
    sources = [dict(floor_id=l['floor_id'], floor_plan_id=l['floor_plan_id'], layout_version_id=l['layout_version_id'], state='canonical')
               for l in eligible_layouts]
    # Latest successful candidate for EACH source page, not one arbitrary PDF page.
    latest = select(func.max(FloorPlanInterpretationRun.id)).group_by(FloorPlanInterpretationRun.floor_plan_page_id)
    query = (select(FloorPlanInterpretationRun, ProjectFloor.id, FloorPlan.original_filename)
        .join(FloorPlan, FloorPlan.id == FloorPlanInterpretationRun.floor_plan_id)
        .join(ProjectFloor, ProjectFloor.id == FloorPlan.project_floor_id)
        .where(ProjectFloor.project_id == project_id, active_floor_plan())
        .order_by(FloorPlanInterpretationRun.id))
    query = query.where(FloorPlanInterpretationRun.processing_job_id == processing_job_id) if processing_job_id is not None else query.where(FloorPlanInterpretationRun.id.in_(latest))
    if floor_plan_id is not None:
        query = query.where(FloorPlan.id == floor_plan_id)
    if draft_preview is not None:
        query = query.where(FloorPlanInterpretationRun.candidate_run_id == draft_preview.candidate_run_id)
    runs = session.execute(query).all()
    scales = latest_scales(session, [r.floor_plan_page_id for r,_,_ in runs])
    legends = {l.id:l for l in session.scalars(select(SymbolLegend).where(SymbolLegend.is_active.is_(True)))}
    missing_inputs = []
    from app.services.shared_conduits import fill_table, share_conduits
    from app.services.homerun_fittings import add_fittings, as_accepted, difference
    live_table, saved_tables = fill_table(pair_rules), {}
    live_style, saved_styles, waiting_paths = defaults['emt_fitting_style'], {}, set()
    other_floors = []
    from app.services.other_floor_wiring import parts_for, shown_part
    for run, floor_id, filename in runs:
        from app.services.plan_naming_service import shown_name
        plan_label = shown_name(session, session.get(FloorPlan, run.floor_plan_id))  # never the database id (A-14)
        if floor_id in verified_floors:
            continue
        candidate = _candidate(run)
        review = find_latest_review(session, interpretation_run_id=run.id)
        document = draft_preview.model_dump(mode='json') if draft_preview is not None else _review_document(review) if review else {}
        if not review and draft_preview is None:
            previous = find_latest_previous_review(session, run=run)
            if previous:
                document = inherit_review_draft(candidate, _candidate(previous[0]), _review_document(previous[1]))
        if 'symbols' not in document:
            document['symbols'] = [dict(id=s.id, disposition='unresolved', symbol_legend_id=None)
                                   for s in candidate.payload.symbols.items]
        saved = saved_version if draft_preview is not None else document if review else None
        if saved is not None:
            saved_tables[run.floor_plan_id] = saved.get('conduit_fill') or {}
            saved_styles[run.floor_plan_id] = saved.get('homerun_fittings')
        name_draft_symbols(document, candidate, legends)
        if draft_preview is None:
            document = annotate_wiring(session, candidate, document, drawing_name=filename)
            document = connect_touching_endpoints(candidate, document)
            # Source contact/corner adaptation establishes shared route context.
            # Resolve its automatic placement again, as the workspace reader
            # does, so short solid leads do not become a separate ceiling run.
            document = annotate_wiring(session, candidate, document, drawing_name=filename)
            document = connect_touching_endpoints(candidate, document)
        scale = scales.get(run.floor_plan_page_id)
        plane = candidate.payload.source_plane
        from app.services.draft_scale_service import source_scale
        metric = source_scale(session, run, plane, scale,
            multiple_views=any(w.code=='separate_source_views' for w in candidate.payload.warnings),
            overrides=dict(paper_size=paper_size,custom_width_mm=custom_width_mm,
                custom_height_mm=custom_height_mm,scale_denominator=scale_denominator))
        ppm, scale_basis = metric['pixels_per_meter'], metric['scale_basis']
        if ppm is None and paper_size:
            missing_inputs.append(f'{plan_label}: paper metadata {paper_size} '
                f'{dimensions[0]} × {dimensions[1]} mm does not establish image scale. '
                'Calibrate a known real-world dimension; paths remain source pixels until then.')
        elevation = latest_elevation(session, floor_id)
        from app.services.application_defaults_service import mounting_defaults, saved_mounting_defaults
        usual_heights = saved_mounting_defaults if saved is not None else mounting_defaults
        # What the panel's floor adds to a homerun that goes there. It counts here and nowhere else.
        beyond = parts_for(session, project_id=project_id, floor_id=floor_id, document=document, kept=(saved or {}).get('other_floor_ways'))
        ways_there = {wire.get('source_device_id'):wire for wire in document.get('generated_wiring',[])
            if wire.get('target_kind')=='other_floor' and wire.get('disposition')!='rejected' and not wire.get('suppression_reason')}
        other_floors += [shown_part(mark,part,ways_there.get(mark),service_height=metric.get('service_height_above_floor_meters'),
            floor_elevation=float(elevation.elevation_meters) if elevation and elevation.elevation_meters is not None else None) for mark,part in beyond.items()]
        measure = lambda plan: document_takeoff(plan, other_floors=beyond, scale=ppm, mounting_defaults={**usual_heights(session),**metric.get('mounting_defaults',{})},
                                service_height_above_floor=metric.get('service_height_above_floor_meters'),automatic_heights=metric.get('height_mode')=='automatic',floor_elevation=float(elevation.elevation_meters)
                                  if elevation and elevation.elevation_meters is not None else None,
                                  assume_connections=bool(context_for(run.floor_plan_id).get('assumeConnections')))
        items = measure(document)
        if draft_preview is not None and saved_version is None:
            # What the homeruns nobody accepted yet would cost. They stay out of every amount below.
            accepted_plan, waiting = as_accepted(document)
            waiting -= {identity for item in items for identity in item.get('path_ids') or []}
            pending = [dict(item, waiting_homerun=True) for item in measure(accepted_plan)
                       if item['kind'] == 'path' and waiting & set(item['path_ids'])] if waiting else []
            waiting_paths |= waiting
            for item in pending:
                item.update(scale_basis=scale_basis, scale_approved=metric['scale_approved'],measurement_state=metric['measurement_state'],estimated=True)
        else:
            pending = []
        for item in items:
            if item['kind'] == 'path':
                item.update(scale_basis=scale_basis, scale_approved=metric['scale_approved'],measurement_state=metric['measurement_state'],estimated=metric['estimated'] or item.get('height_assumed',False) or item.get('place_assumed',False))
        missing_drops = {note for item in items for note in item.get('missing_vertical_inputs', [])}
        if missing_drops:
            missing_inputs.append(f'{plan_label}: {len(missing_drops)} attached devices have unmeasured drops/rises. '
                'Subtotal excludes these lengths. Save floor elevation, wire elevation and device mounting heights; a scale is required.')
        rows.extend(dict(row, floor_id=floor_id, floor_plan_id=run.floor_plan_id, page_id=run.floor_plan_page_id,
            candidate_run_id=run.candidate_run_id) for row in [*items, *pending])
        sources.append(dict(floor_id=floor_id, floor_plan_id=run.floor_plan_id, floor_plan_name=plan_label, page_id=run.floor_plan_page_id,
            processing_job_id=run.processing_job_id,candidate_run_id=run.candidate_run_id, review_revision=review.revision_number if review else None,
            state='canvas_preview' if draft_preview is not None else 'saved_draft' if review else 'detected_draft', pixels_per_meter=ppm,
            scale_revision_id=scale.id if scale and scale_basis in ('measured_page', 'paper_ruler_draft') else None,
            scale_basis=scale_basis, assumed_paper_size=metric.get('paper_size'),
            custom_width_mm=metric.get('custom_width_mm'), custom_height_mm=metric.get('custom_height_mm'),
            scale_denominator=metric.get('scale_denominator'), scale_approved=metric['scale_approved'],
            source_width_mm=metric.get('source_width_mm'),source_height_mm=metric.get('source_height_mm'),
            display_sheet=metric.get('display_sheet'),
            measurement_state=metric['measurement_state'],estimated=metric['estimated'],
            scale_reason=metric.get('scale_reason')))
    reused = saved_circuit_takeoff(session, user, project_id, rows, materials,
        scope_floors=verified_floors if floor_plan_id is not None else None) if draft_preview is None else False
    if not reused:
        missing_inputs.append('Wire purchasing quantities require saved circuit specifications for a current measured project route; missing or stale specifications are not assumed.')
    from app.services.wiring_bom_components import paired_wiring_components
    rows = paired_wiring_components(rows, materials)
    scopes={plan_id:context_for(plan_id) for plan_id in plan_order(rows)}
    planning_counts={plan_id:(choice.get('automaticDefaults') or {}).get('conductor_count',defaults['planning_conductor_count']) for plan_id,choice in scopes.items()}
    excluded_devices=sum(r['kind']=='device' and not device_allowed(r['name'],scopes[r.get('floor_plan_id')].get('layoutType')) for r in rows)
    rows=[r for r in rows if (device_allowed(r['name'],scopes[r.get('floor_plan_id')].get('layoutType')) if r['kind']=='device' else
        not scopes[r.get('floor_plan_id')].get('layoutType') or not r.get('connected_layout_categories') or bool(set(layout_values(scopes[r.get('floor_plan_id')]['layoutType'])) & set(r['connected_layout_categories'])))]
    for row in rows:
        choice=scopes[row.get('floor_plan_id')]
        connected=row.get('connected_layout_categories') or []
        inferred=device_layout(row['name']) if row['kind']=='device' else connected[0] if len(connected)==1 else None
        selected_types=layout_values(choice.get('layoutType'))
        row['layout_category']=(selected_types[0] if len(selected_types)==1 else inferred if inferred in selected_types or not selected_types else None)
        if row['kind']=='path' and row['layout_category'] is None and connected and set(connected)<={'lighting','power'}:
            row['layout_category']='power' if 'power' in selected_types else 'lighting' if 'lighting' in selected_types else None
        if row.get('material_kind')=='wire' and row.get('conductor_count') is None and choice.get('conductorCount'):
            row['conductor_count']=choice['conductorCount']
    from app.services.workspace_products import split_devices,apply_network_choices
    rows=split_devices(rows,scopes)
    scope_rows={plan_id:[r for r in rows if r.get('floor_plan_id')==plan_id] for plan_id in scopes}
    result=price_rows([],materials,canvas_preview=draft_preview is not None,device_defaults=False)
    for plan_id,items in scope_rows.items():
        choice=scopes[plan_id]
        from app.services.plan_material_setup import apply_layout_wires
        apply_layout_wires(items,choice,approved_materials,defaults)
        if choice['wire'] is not None or choice.get('wirePricePerMeter') is not None:
            apply_wire_choice(items,approved_materials,choice['wire'],meters_per_unit=choice.get('wireMetersPerUnit'),price_per_meter=choice.get('wirePricePerMeter'))
        elif choice.get('wireMetersPerUnit') is not None:
            raise ValueError('Choose a wire product before entering its purchase length.')
        fill_planning_conductor_counts(items,approved_materials,planning_counts[plan_id],wire_id=choice['wire'])
        pair_rows(items,pair_rules,wire_id=choice['wire'],conduit_id=choice['conduit'],materials=approved_materials)
        result['items'].extend(price_rows(items,scoped_catalog(choice),canvas_preview=draft_preview is not None,device_defaults=False)['items'])
    from app.services.product_compatibility import inch_sizes
    choices = [dict({k: m[k] for k in ('id','code','name','unit','unit_price','currency')},brand=product_brand(m),nominal_inches=min(inch_sizes(m['name']),default=None),meters_per_unit=wire_unit_length(m) or (3 if m['unit']=='length' else None))
        for m in sorted(conduit_choices(approved_materials),key=lambda m:(min(inch_sizes(m['name']),default=1000),product_brand(m) or '',m['name']))]
    calculator_quotes={}
    for row in result['items']:
        choice=scopes[row.get('floor_plan_id')]
        selected=choice['conduit'] if row.get('material_kind')=='conduit' else choice['wire'] if row.get('material_kind')=='wire' else None
        if selected is not None and row.get('material_id')==selected and row.get('line_total') is not None:
            calculator_quotes[(row.get('floor_plan_id'),row['material_kind'],row['unit'])]={key:row.get(key) for key in (
                'material_id','material_name','unit_price','currency','price_source','price_revision_id')}
    from app.services.item_pricing_service import apply_prices
    result = apply_prices(session, project_id, result, materials)
    # Resolve pairs after client matching as well as explicit product selection.
    for plan_id,choice in scopes.items():
        fill_planning_conductor_counts([r for r in result['items'] if r.get('floor_plan_id')==plan_id],approved_materials,planning_counts[plan_id],wire_id=choice['wire'])
        pair_rows([r for r in result['items'] if r.get('floor_plan_id')==plan_id],pair_rules,
            wire_id=choice['wire'],conduit_id=choice['conduit'],materials=approved_materials)
    for row in result['items']:
        if row.get('material_kind')=='conduit' and row.get('automatic_material_pair'):
            if row.get('material_id')==row['preferred_material_id'] and row.get('price_source') in ('client_upload','manual_override','item_project') and row.get('line_total') is not None:
                continue
            quote=next((m for m in scoped_catalog(scopes[row.get('floor_plan_id')]) if m['id']==row['preferred_material_id']),None)
            if quote:
                factor=row.get('purchase_meters_per_unit') or wire_unit_length(quote)
                row.update(material_id=quote['id'],material_name=quote['name'],purchase_meters_per_unit=factor,price_revision_id=quote.get('price_revision_id'))
                if row['unit']=='meter' and factor and quote['unit_price'] is not None and not row.get('material_conflict') and not row.get('electrical_assignment_required'):
                    rate=Decimal(str(quote['unit_price']))/Decimal(str(factor))
                    row.update(unit_price=rate,currency=quote['currency'],line_total=Decimal(str(row['quantity']))*rate,pricing_state='priced',price_source=quote.get('price_source','catalog'))
    # Uploaded/explicit item prices resolve against their original identity first.
    # Adding a default material must not invalidate an existing client fingerprint.
    for row in result['items']:
        if row['pricing_state'] not in ('material_not_found','missing_price','ambiguous_material') or row.get('item_price_warning'):
            continue
        from app.services.material_assembly_service import choose_default
        default=choose_default(row,materials)
        if default and default['unit_price'] is not None:
            row.update(material_id=default['id'],material_name=default['name'],unit_price=default['unit_price'],
                currency=default['currency'],price_revision_id=default['price_revision_id'],price_source='catalog_assembly',
                line_total=Decimal(str(row['quantity']))*default['unit_price'],pricing_state='priced',
                assembly_id=default['id'],assembly=default['assembly'],default_brand_used=True)
            if default['assembly'].get('assumed'): row['estimated']=True
            if default['assembly'].get('scope_complete') is False: row['assembly_scope_incomplete']=True
            row['basis']+=' Admin-configured assembly for unspecified brand. '+default['assembly']['scope']+' Shipping excluded.'
    from app.services.draft_device_pricing import apply_choices,groups,selections
    selected_devices=selections(effective_choice.get('deviceMaterials'))
    device_groups=groups(result['items'],approved_materials)
    for plan_id,choice in scopes.items():
        apply_choices([r for r in result['items'] if r.get('floor_plan_id')==plan_id],approved_materials,selections(choice.get('deviceMaterials')))
    for row in result['items']:
        if row.get('workspace_material_id'):
            if any(m['id']==row['workspace_material_id'] for m in approved_materials):
                apply_choices([row],approved_materials,{row['class_id']:row['workspace_material_id']})
            else:row.update(material_id=None,material_name=None,unit_price=None,currency=None,line_total=None,pricing_state='material_not_found')
    # Explicit calculator rates win over uploaded rates, without rewriting any
    # client price list, item assignment or captured historical estimate.
    for row in result['items']:
        selected_quote=calculator_quotes.get((row.get('floor_plan_id'),row.get('material_kind'),row['unit']))
        if selected_quote and not row.get('material_conflict') and not row.get('electrical_assignment_required'):
            row.update(selected_quote,client_product_name=None,client_unit_price=None,
                line_total=Decimal(str(row['quantity']))*Decimal(str(selected_quote['unit_price'])),
                pricing_state='partial_measurement_priced' if row.get('missing_vertical_inputs') else 'priced')
        rate = conduit_price_per_meter if row.get('material_kind')=='conduit' else scopes[row.get('floor_plan_id')].get('wirePricePerMeter') if row.get('material_kind')=='wire' else None
        if rate is not None and row['unit']=='meter' and not row.get('material_conflict') and not row.get('electrical_assignment_required'):
            amount=Decimal(str(rate))
            if not amount.is_finite() or not 0<=amount<=1_000_000_000:
                raise ValueError('Invalid manual path price per metre.')
            row.update(unit_price=amount,currency='PHP',line_total=Decimal(str(row['quantity']))*amount,
                price_source='manual_draft',pricing_state='partial_measurement_priced' if row.get('missing_vertical_inputs') else 'custom_priced')
    result['priced_subtotals']={}
    # A missing scale blocks quantities, not the identity/price of a selected
    # product. Keep its purchase quote separate from the unmeasured line cost.
    for row in result['items']:
        if row.get('kind')!='path' or row.get('line_total') is not None:continue
        choice=scopes[row.get('floor_plan_id')]
        selected=choice['wire'] if row.get('material_kind')=='wire' else row.get('preferred_material_id')
        quote=next((m for m in scoped_catalog(choice) if m['id']==selected),None)
        if quote:
            override=purchase_prices(choice.get('purchasePricing')).get(row.get('material_kind'))
            amount=override.get('price') if override and override['material_id']==selected else None
            row.update(material_id=selected,material_name=quote['name'],catalog_unit_price=amount if amount is not None else quote['unit_price'],
                catalog_price_unit=quote['unit'],catalog_currency='PHP' if amount is not None else quote['currency'],
                client_product_name=None,client_unit_price=None,unit_price=None)
    apply_network_choices(result['items'],scopes,approved_materials,pair_rules,planning_counts=planning_counts)
    from app.services.wiring_bom_components import apply_conductor_quantity, is_single_conductor, row_product_text
    for row in result['items']:
        if row.get('material_kind')=='wire' and not row.get('saved_route_version_id'):
            automatic=scopes[row.get('floor_plan_id')].get('automaticDefaults') or {}
            # The 'Conductors per route' default for this route. The item-price preview
            # applies it when the proposed product is single-conductor wire.
            row['default_conductor_count']=automatic.get('conductor_count',defaults['planning_conductor_count'])
            # Client-priced single-conductor wire gets the default too, flagged as
            # assumed (user decision, 10 Dec 2026).
            if row.get('conductor_count') is None and is_single_conductor(*row_product_text(row)):
                row.update(conductor_count=row['default_conductor_count'],conductor_count_assumed=True,estimated=True)
        apply_conductor_quantity(row)
    def purchase(rows):
        """Shared conduits, whole pieces for each floor and fittings: what depends on all the wires together."""
        rows,conduits=share_conduits(rows,pair_rules,lambda plan_id:scoped_catalog(scopes[plan_id]),lambda plan_id:saved_tables.get(plan_id,live_table))
        purchase_quantities(rows,materials,{},overrides_by_plan={key:purchase_prices(value.get('purchasePricing')) for key,value in scopes.items()},
            catalogs_by_plan={key:{m['id']:m for m in scoped_catalog(value)} for key,value in scopes.items()})
        for row in rows:
            if row.get('compatible_pair_missing'):
                row.update(line_total=None,pricing_state='compatible_conduit_required')
        rows,bends=add_fittings(rows,lambda plan_id:scoped_catalog(scopes[plan_id]),lambda plan_id:saved_styles.get(plan_id,live_style))
        return rows,conduits,bends
    everything=deepcopy(result['items']) if waiting_paths else []
    result['items'],homerun_conduits,homerun_bends=purchase([row for row in result['items'] if not row.pop('waiting_homerun',False)])
    waiting_homeruns=difference(result['items'],purchase(everything)[0],waiting_paths) if waiting_paths else None
    for row in result['items']:
        if row['line_total'] is not None:
            currency=row['currency']
            result['priced_subtotals'][currency]=result['priced_subtotals'].get(currency,Decimal(0))+row['line_total']
    result['unpriced_items']=sum(row['line_total'] is None for row in result['items'])
    if project_pricing:
        result['basis'][2] = ('Costs: latest confirmed client import, version '
            f'{project_pricing["version_number"]}, normalized using reviewed purchase-unit conversions. '
            'Absent client prices use compatible approved catalog prices; explicit draft overrides are retained. '
            'Shared catalog and saved estimate prices are unchanged.')
    # Read-only product identity for presentation. Never affects price selection.
    visual_catalog = {m['id']: m for m in approved_materials}
    for row in result['items']:
        product = visual_catalog.get(row.get('material_id'))
        if product:
            row.update(material_code=product.get('code'), material_category=product.get('category'),
                brand=product_brand(product))
        if product and not row.get('client_price_only') and not row.get('client_product_name'):
            row['product_identity'] = dict(material_id=product['id'], code=product.get('code'),
                brand=product_brand(product),
                device_type=(product.get('assembly') or {}).get('device_type'),
                components=(product.get('assembly') or {}).get('components', []))
    decimal_quantities(result['items'])
    from app.geometry.canonical_takeoff import label_assigned_paths
    label_assigned_paths(result['items'])
    from app.services.project_budget import comparison
    budget=comparison(session,project_id,result['priced_subtotals'],incomplete=bool(result['unpriced_items'] or any(r.get('missing_vertical_inputs') or r.get('trace_incomplete') for r in result['items']))) if floor_plan_id is None else None
    active_legends=session.scalars(select(SymbolLegend).where(SymbolLegend.is_active.is_(True))).all()
    return dict(result,project_id=project_id,budget_comparison=budget, sources=sources, calculated_at=now.isoformat(), project_pricing=project_pricing,
                material_selection=resolve_choices(choice_document,floor_plan_id),material_selection_revision=saved_choices.version_number if saved_choices else 0,
                layout_type=effective_choice.get('layoutType'),excluded_device_groups=excluded_devices,
                default_conductor_count=(effective_choice.get('automaticDefaults') or {}).get('conductor_count',defaults['planning_conductor_count']),
                allowed_symbol_legend_ids=[legend.id for legend in active_legends if device_allowed(legend.name,effective_choice.get('layoutType'))],
                # What the plan would have to show as well before the other devices can be counted.
                other_symbol_legend_layouts={legend.id:device_layout(legend.name) for legend in active_legends if not device_allowed(legend.name,effective_choice.get('layoutType'))},
                conduit_materials=choices, selected_conduit_material_id=conduit_material_id, requested_paper_size=paper_size,
                device_groups=device_groups,selected_device_materials=selected_devices,
                wire_materials=[dict({k: m[k] for k in ('id','code','name','unit','unit_price','currency')},brand=product_brand(m),meters_per_unit=wire_unit_length(m)) for m in wire_choices(approved_materials) if wire_allowed(m,effective_choice.get('layoutType'))],
                wire_conduit_pairs=pair_rules,homerun_conduits=homerun_conduits,homerun_bends=homerun_bends,other_floors=other_floors,waiting_homeruns=waiting_homeruns,
                selected_wire_material_id=wire_material_id,
                wire_meters_per_unit=wire_meters_per_unit, wire_price_per_meter=wire_price_per_meter,
                custom_width_mm=custom_width_mm, custom_height_mm=custom_height_mm,
                catalog_materials=len(materials), missing_inputs=missing_inputs,
                scope='plan' if floor_plan_id is not None else 'project')
