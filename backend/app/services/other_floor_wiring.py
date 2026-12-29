"""Homeruns whose panel is on another floor (R7).

A Designer chooses the panel and the place where the wires go through, on both plans. This module works out
the rest of the way on the other plan, and its lengths. The height between the floors comes from the floor
heights that a Designer typed. Without them there is no length, so there is no price either.
The whole way counts in the plan with the homerun, never in the plan with the panel.
"""
from functools import lru_cache
import math

from sqlalchemy import func, select

from app.geometry.device_mounting import connection_height, is_power_panel, resolved_mounting
from app.geometry.path_lengths import turns_from_end
from app.models import FloorElevationSetting, FloorPlan, FloorPlanInterpretationRun as Run, ProjectFloor, SymbolLegend
from app.repositories.analysis_settings_repository import latest_elevation, latest_scales
from app.repositories.floor_plan_interpretation_repository import find_latest_previous_review, find_latest_review
from app.repositories.floor_plan_lifecycle_repository import active_floor_plan
from app.routing.graph import RoutingError
from app.routing.homerun_paths import HomerunPaths
from app.services.interpretation_records import PlanInterpretationError, _authorized_run, _candidate, _review_document

LINK = ('floor_plan_id', 'floor_plan_page_id', 'panel_id', 'other_center')


def _live(items):
    return [item for item in items if item.get('disposition') != 'rejected']


def _other_runs(session, project_id, floor_id):
    """The latest scan of every page that belongs to another floor of the project."""
    latest = select(func.max(Run.id)).group_by(Run.floor_plan_page_id)
    return (select(Run, FloorPlan, ProjectFloor).join(FloorPlan, FloorPlan.id == Run.floor_plan_id)
        .join(ProjectFloor, ProjectFloor.id == FloorPlan.project_floor_id)
        .where(Run.id.in_(latest), ProjectFloor.project_id == project_id, ProjectFloor.id != floor_id, active_floor_plan())
        .order_by(ProjectFloor.sort_order, ProjectFloor.id, FloorPlan.id, Run.floor_plan_page_id))


def _drawing(session, run):
    """What is on that plan now: the last saved version, or else what the scan found."""
    candidate, review = _candidate(run), find_latest_review(session, interpretation_run_id=run.id)
    document = _review_document(review) if review else {}
    if not review and (previous := find_latest_previous_review(session, run=run)):
        from app.ai.floor_plan_interpretation.reviewed_reference import inherit_review_draft
        document = inherit_review_draft(candidate, _candidate(previous[0]), _review_document(previous[1]))
    found = {symbol.id: symbol for symbol in candidate.payload.symbols.items}
    names = dict(session.execute(select(SymbolLegend.id, SymbolLegend.name)).all())
    symbols = []
    for symbol in document.get('symbols', [dict(id=identity) for identity in found]):
        seen = found.get(symbol['id'])
        name = names.get(symbol.get('symbol_legend_id')) or symbol.get('class_name') or (
            (seen.training_legend.name if seen.training_legend else seen.observed_label) if seen else None)
        center = symbol.get('center') or (seen.center.model_dump() if seen else None)
        if center:
            symbols.append(dict(symbol, class_name=name, center=center))
    lines = {key: document.get(key, [item.model_dump(mode='json') for item in getattr(candidate.payload, key).items]) for key in ('walls', 'rooms')}
    return candidate, dict(symbols=_live(symbols), **{key: _live(items) for key, items in lines.items()})


def _panels(symbols):
    """The power panels with the names the editor shows: their own letters, or a number."""
    seen, result = {}, []
    for symbol in symbols:
        name = symbol.get('class_name') or ''
        seen[name] = seen.get(name, 0)+1
        if is_power_panel(name):
            result.append(dict(symbol, shown_name=symbol.get('panel_name') or f'Panel board {seen[name]}'))
    return result


@lru_cache(maxsize=256)
def _route(start, panel, regions, walls, rooms):
    """The best way on the other plan, from the place where the wires come through to the panel."""
    within = lambda box, point: box[0] <= point[0] <= box[2] and box[1] <= point[1] <= box[3]
    bounds = next((box for box in regions if within(box, start) and within(box, panel)), None)
    if bounds is None:
        return None  # They are on two drawings of one sheet.
    try:
        return tuple(HomerunPaths(panel, bounds, walls, rooms=rooms, marks=[start], reach=(12, 40)).find(start)[0])
    except RoutingError:
        return None


def _way(session, run, link):
    """The other plan's share of the way, as a saved plan keeps it: the points and the panel with its height."""
    candidate, drawing = _drawing(session, run)
    way = {key: link[key] for key in LINK}
    panel = next((item for item in _panels(drawing['symbols']) if item['id'] == link['panel_id']), None)
    if panel is None:
        return dict(way, panel=None, points=None)
    at = lambda point: (point['x'], point['y'])
    plane = candidate.payload.source_plane
    regions = tuple((r.bounds.x, r.bounds.y, r.bounds.x+r.bounds.width, r.bounds.y+r.bounds.height)
                    for r in candidate.payload.regions if r.kind == 'plan_region') or ((0, 0, plane.width_pixels, plane.height_pixels),)
    walls = tuple((at(w['start']), at(w['end']), max(2, float(w.get('estimated_thickness_pixels') or 6)/2)) for w in drawing['walls'])
    points = (at(link['other_center']),) if link['other_center'] == panel['center'] else _route(
        at(link['other_center']), at(panel['center']), regions, walls, tuple(tuple(at(p) for p in room['boundary']) for room in drawing['rooms']))
    kept = ('id', 'class_name', 'center', 'panel_name', 'shown_name', 'mounting_height_meters', 'mounting_reference', 'mounting_height_source', 'terminal_offset_meters')
    return dict(way, panel={key: panel[key] for key in kept if panel.get(key) is not None}, points=points and [dict(x=x, y=y) for x, y in points])


def ways_for(session, *, project_id, floor_id, document, kept=()):
    """{homerun mark: (way, run, plan, floor)}. `kept` are the ways of a saved plan: they stay as they were saved."""
    saved = {tuple(str(way[key]) for key in LINK): way for way in kept or () if way.get('points')}
    result, found = {}, {}
    for symbol in _live(document.get('symbols', [])):
        link = symbol.get('homerun_other_floor')
        if not link:
            continue
        key = tuple(str(link[name]) for name in LINK)
        if key not in found:
            row = session.execute(_other_runs(session, project_id, floor_id).where(
                FloorPlan.id == link['floor_plan_id'], Run.floor_plan_page_id == link['floor_plan_page_id'])).first()
            found[key] = (saved.get(key) or _way(session, row[0], link), *row) if row else None
        result[symbol['id']] = found[key]
    return result


def ways_to_keep(session, *, project_id, floor_id, document):
    """What a saved plan remembers of the other plans, so that a later change there leaves it alone."""
    unique = {tuple(str(found[0][key]) for key in LINK): found[0] for found in ways_for(
        session, project_id=project_id, floor_id=floor_id, document=document).values() if found}
    return list(unique.values())


def _height(session, floor_id):
    saved = latest_elevation(session, floor_id)
    return float(saved.elevation_meters) if saved and saved.elevation_meters is not None else None


def _measure(session, floor_id, way, run, plan, floor):
    """The lengths on the other floor, or in `state` what is still missing for them."""
    here, there = _height(session, floor_id), _height(session, floor.id)
    part = dict(state='ok', floor_id=floor.id, floor_plan_id=plan.id, processing_job_id=run.processing_job_id, floor_name=floor.name,
        difference_meters=None if None in (here, there) else here-there)
    if way['panel'] is None:
        return dict(part, state='panel')
    part['panel_name'] = way['panel'].get('shown_name') or 'Panel board'
    if not way['points']:
        return dict(part, state='way')
    from app.services.application_defaults_service import mounting_defaults
    from app.services.draft_scale_service import source_scale
    candidate = _candidate(run)
    metric = source_scale(session, run, candidate.payload.source_plane, latest_scales(session, [run.floor_plan_page_id]).get(run.floor_plan_page_id),
        multiple_views=any(warning.code == 'separate_source_views' for warning in candidate.payload.warnings))
    scale, ceiling = metric['pixels_per_meter'], metric.get('service_height_above_floor_meters')
    panel = resolved_mounting(way['panel'], way['panel']['class_name'], defaults={**mounting_defaults(session), **metric.get('mounting_defaults', {})})
    if not scale:
        return dict(part, state='scale')
    if ceiling is None or connection_height(panel) is None:
        return dict(part, state='ceiling')
    length = sum(math.dist((a['x'], a['y']), (b['x'], b['y'])) for a, b in zip(way['points'], way['points'][1:]))/scale
    part.update(horizontal_meters=length, ceiling_meters=ceiling, panel_meters=connection_height(panel),
        turns=[(distance/scale, angle) for distance, angle in turns_from_end(way['points'])],
        panel_height_assumed=panel.get('mounting_height_source') == 'ved_default', estimated=bool(metric['estimated']),
        # It never shares a conduit with a homerun that goes through at another place.
        key=(way['floor_plan_id'], way['floor_plan_page_id'], way['panel_id'], way['other_center']['x'], way['other_center']['y']))
    return dict(part, state='height') if part['difference_meters'] is None else part


def parts_for(session, *, project_id, floor_id, document, kept=()):
    """{homerun mark: what the other floor adds to it}, for the takeoff."""
    measured, result = {}, {}
    centers = {symbol['id']: symbol['homerun_other_floor']['center'] for symbol in document.get('symbols', []) if symbol.get('homerun_other_floor')}
    for mark, found in ways_for(session, project_id=project_id, floor_id=floor_id, document=document, kept=kept).items():
        if found is None:
            result[mark] = dict(state='panel')
            continue
        if id(found) not in measured:
            measured[id(found)] = _measure(session, floor_id, *found)
        result[mark] = dict(measured[id(found)], center=centers[mark])
    return result


def between_floors(part, height):
    """(metres between the floors, metres down or up to the panel) for a wire at this height above its own floor.

    Where the wires come through at the panel itself, they go straight to it.
    """
    start = part['difference_meters']+height
    if part['horizontal_meters'] <= 1e-6:
        return abs(start-part['panel_meters']), 0.0
    return abs(start-part['ceiling_meters']), abs(part['ceiling_meters']-part['panel_meters'])


def shown_part(mark, part, wire, *, floor_elevation, service_height):
    """What the screen says about a homerun to another floor: what is missing, or how long each piece is."""
    from app.services.draft_takeoff import reach_other_floor
    keys = ('state', 'floor_id', 'floor_plan_id', 'processing_job_id', 'floor_name', 'panel_name', 'difference_meters')
    result = dict({key: part.get(key) for key in keys}, mark_id=mark)
    if part['state'] == 'ok' and service_height is None:
        return dict(result, state='ceiling_here')
    reached = wire and reach_other_floor(wire, {mark: part}, floor_elevation, service_height)
    if reached:
        result.update(between_meters=reached[1], there_meters=part['horizontal_meters']+reached[2])
    return dict(result, state='end') if wire and not reached and part['state'] == 'ok' else result


def other_floors(session, *, current_user, floor_plan_id):
    """The plans of the other floors with their panels, for the Designer to choose from."""
    own = _authorized_run(session, current_user=current_user, floor_plan_id=floor_plan_id, write=False)
    floor = session.get(ProjectFloor, session.get(FloorPlan, own.floor_plan_id).project_floor_id)
    from app.services.plan_naming_service import shown_name
    here, result = _height(session, floor.id), []
    for run, plan, other in session.execute(_other_runs(session, floor.project_id, floor.id)).all():
        candidate, drawing = _drawing(session, run)
        there = _height(session, other.id)
        result.append(dict(floor_plan_id=plan.id, floor_plan_page_id=run.floor_plan_page_id, processing_job_id=run.processing_job_id,
            floor_name=other.name, plan_name=shown_name(session, plan),
            height_difference_meters=None if None in (here, there) else here-there,
            width=candidate.payload.source_plane.width_pixels, height=candidate.payload.source_plane.height_pixels,
            panels=[dict(id=panel['id'], name=panel['shown_name'], center=panel['center']) for panel in _panels(drawing['symbols'])]))
    return dict(floor_name=floor.name, plans=result)


def save_height(session, *, current_user, floor_plan_id, other_floor_plan_id, difference_meters):
    """How much higher this floor is than the other one. It is saved for both floors."""
    from app.repositories import plan_measurement_repository
    own = _authorized_run(session, current_user=current_user, floor_plan_id=floor_plan_id, write=True)
    floor = session.get(ProjectFloor, session.get(FloorPlan, own.floor_plan_id).project_floor_id)
    other = session.scalar(select(ProjectFloor).join(FloorPlan, FloorPlan.project_floor_id == ProjectFloor.id).where(
        FloorPlan.id == other_floor_plan_id, ProjectFloor.project_id == floor.project_id, ProjectFloor.id != floor.id, active_floor_plan()))
    if other is None:
        raise PlanInterpretationError('INTERPRETATION_NOT_FOUND')
    for identity in sorted((floor.id, other.id)):
        plan_measurement_repository.lock_floor(session, identity)
    here, there = _height(session, floor.id), _height(session, other.id)
    # The panel's floor keeps its height when it has one. With neither known, only the difference matters.
    if there is None:
        there = here-difference_meters if here is not None else 0.0
    for identity, value, known in ((other.id, there, _height(session, other.id)), (floor.id, there+difference_meters, here)):
        if known is None or abs(known-value) > 1e-9:
            session.add(FloorElevationSetting(project_floor_id=identity, elevation_meters=round(value, 9), reviewed_by_user_id=current_user.id,
                evidence_notes='Designer-entered height between two floors, for homeruns to a panel on another floor.'))
    session.commit()
