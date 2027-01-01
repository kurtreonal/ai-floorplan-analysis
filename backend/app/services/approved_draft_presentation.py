"""Read-only, immutable Admin-reviewed drafts for the assigned Client."""
from sqlalchemy import select
from app.models import FloorPlan, ProjectFloor, FloorPlanInterpretationRun as Run, FloorPlanInterpretationReview as Review
from app.models.account_security import AdminActivity
from app.repositories.floor_plan_lifecycle_repository import active_floor_plan
from app.services.draft_approval_service import latest_action, latest_plan_decision

FIELDS = {
    'walls': {'id','disposition','start','end','thickness_meters','height_meters','estimated_thickness_pixels'},
    'rooms': {'id','disposition','name','boundary','floor_finish'},
    'symbols': {'id','disposition','center','class_name','class_id','symbol_legend_id','mounting_height_meters',
        'mounting_wall_id','mounting_reference','mounting_height_source','terminal_offset_meters'},
    'openings': {'id','disposition','kind','points','sill_height_meters','top_height_meters','swing'},
    'furniture': {'id','kind','center','turn_degrees','size_meters'},
}
WIRE_FIELDS = {'id','disposition','points','completeness','elevation_meters','height_above_floor_meters',
    'line_style','installation_method','wiring_legend_id','wiring_legend_name','device_attachments',
    'junction_attachments','circuit_id','vertex_ids','network_lineage','path_origin','suppression_reason','assignment_state'}


# What the 3D view needs to draw a plan true to size, as the Designer sees it. Only for the look: quantities and
# prices come from the captured BOM.
SIZE_FIELDS = ('pixels_per_meter','estimated','height_basis','height_mode','ceiling_height_meters','floor_elevation_meters',
    'service_height_above_floor_meters','mounting_defaults','opening_defaults')


def geometry_document(saved):
    result = {}
    for key in ('walls','rooms','symbols','observed_wiring','generated_wiring'):
        result[key] = [{k:v for k,v in row.items() if k in FIELDS.get(key,WIRE_FIELDS)} for row in saved.get(key,[])]
    if saved.get('openings'):  # Versions saved before doors and windows existed stay as they were.
        result['openings'] = [{k:v for k,v in row.items() if k in FIELDS['openings']} for row in saved['openings']]
        result['opening_defaults'] = saved.get('opening_defaults')
    if saved.get('furniture'):
        result['furniture'] = [{k:v for k,v in row.items() if k in FIELDS['furniture']} for row in saved['furniture']]
    for wire in result['observed_wiring'] + result['generated_wiring']:
        wire['device_attachments'] = [{k:v for k,v in a.items() if k in ('symbol_id','point_index','terminal_id')}
            for a in wire.get('device_attachments',[])]
    return result


def passages(db, saved, project_id):
    """Where homeruns go through to a panel on another floor: the places, and only the name of that floor."""
    going = {wire.get('source_device_id') for wire in saved.get('generated_wiring',[]) if wire.get('target_kind') == 'other_floor'
        and wire.get('disposition') != 'rejected' and not wire.get('suppression_reason')}
    found = [mark['homerun_other_floor'] for mark in saved.get('symbols',[])
        if mark['id'] in going and mark.get('disposition') != 'rejected' and mark.get('homerun_other_floor')]
    names = dict(db.execute(select(FloorPlan.id, ProjectFloor.name).join(ProjectFloor, FloorPlan.project_floor_id == ProjectFloor.id)
        .where(ProjectFloor.project_id == project_id, FloorPlan.id.in_({way['floor_plan_id'] for way in found}))).all()) if found else {}
    return list({(way['center']['x'], way['center']['y']): dict(x=way['center']['x'], y=way['center']['y'],
        floor_name=names.get(way['floor_plan_id'])) for way in found}.values())


def current_sizes(db, run):
    from app.services.interpretation_records import _routing_context
    sizes = _routing_context(db, run)
    return {key: sizes.get(key) for key in SIZE_FIELDS}


def drawing(db, review, run, project_id):
    """One saved revision for a read-only plan view: its page size, geometry and sizes, nothing else.

    An approved revision keeps the sizes its published materials were measured with. One that waits for a decision,
    or was approved before sizes were captured, has today's.
    Never includes candidate diagnostics, storage paths or a newer revision."""
    from app.services.approved_bom_publication import latest
    from app.services.interpretation_records import _candidate, _review_document
    plane = _candidate(run).payload.source_plane
    captured = next((plan.get('sizes') for plan in (latest(db, project_id) or {}).get('plans', []) if plan['review_id'] == review.id), None)
    saved = _review_document(review)
    return dict(width=plane.width_pixels, height=plane.height_pixels, draft=geometry_document(saved),
                passages=passages(db, saved, project_id), sizes=captured or current_sizes(db, run))


def approved_drafts(db, project_id, *, documents=False):
    rows = db.execute(select(Review, Run, FloorPlan, ProjectFloor)
        .join(Run, Review.interpretation_run_id == Run.id)
        .join(FloorPlan, Run.floor_plan_id == FloorPlan.id)
        .join(ProjectFloor, FloorPlan.project_floor_id == ProjectFloor.id)
        .where(ProjectFloor.project_id == project_id, active_floor_plan(),
            select(AdminActivity.id).where(AdminActivity.target_type == 'review',
                AdminActivity.target_id == Review.id, AdminActivity.action == 'DRAFT_APPROVED').exists())
        .order_by(Review.id.desc())).all()
    result, seen = [], set()
    for review, run, plan, floor in rows:
        if plan.id in seen:
            continue
        action = latest_action(db, review.id)
        if not action or action.action != 'DRAFT_APPROVED':
            continue
        current=latest_plan_decision(db,plan.id)
        if not current or current.id!=action.id:continue
        seen.add(plan.id)
        item = dict(id=f'review-{review.id}', floor_id=floor.id, floor_name=floor.name,
            version=review.revision_number, approved_at=action.created_at, kind='approved_draft')
        if documents:
            # Pricing remains a separate captured publication.
            item.update(drawing(db, review, run, project_id))
        result.append(item)
    return result
