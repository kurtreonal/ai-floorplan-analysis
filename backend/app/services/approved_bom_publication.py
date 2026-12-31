"""Immutable client BOMs captured from explicitly Admin-approved draft revisions.

Stored in the `draft_bom_publications` table (16 December 2026). Older JSON files under
REPORT_DIR/client-bom are imported once by scripts/import_draft_bom_files.py.
"""
from datetime import datetime,timezone
from decimal import Decimal,ROUND_CEILING,ROUND_HALF_UP
import json
from fastapi import HTTPException
from sqlalchemy import select
from app.models import FloorPlanInterpretationReview as Review,FloorPlanInterpretationRun as Run
from app.models.account_security import AdminActivity

ACTION='DRAFT_BOM_PUBLISHED'


def latest(db,project_id,*,verify_approvals=False):
    action=db.scalar(select(AdminActivity).where(AdminActivity.action==ACTION,AdminActivity.target_type=='project',AdminActivity.target_id==project_id).order_by(AdminActivity.id.desc()).limit(1))
    if not action:return None
    from app.models.client_workflow import DraftBomPublication
    stored=db.scalar(select(DraftBomPublication).where(DraftBomPublication.admin_activity_id==action.id))
    if stored is None:return None
    try:
        data=dict(stored.document)
        if data.get('project_id')!=project_id:return None
        if verify_approvals:
            from app.services.approved_draft_presentation import approved_drafts
            approved={int(item['id'].removeprefix('review-')) for item in approved_drafts(db,project_id)}
            if {plan['review_id'] for plan in data.get('plans',[])}!=approved:return None
        return data
    except (ValueError,AttributeError,TypeError):return None


def preview(review,run):
    from app.schemas import plan_interpretation as schema
    from app.services.interpretation_records import _review_document
    saved=_review_document(review)
    # Furniture is only a look, so it has no part in what is counted and priced here.
    data={key:value for key,value in saved.items() if key in schema.PlanReviewRequest.model_fields and key!='furniture'}
    for key,model in [('walls',schema.PlanWallReview),('rooms',schema.PlanRoomReview),('symbols',schema.PlanSymbolReview),('observed_wiring',schema.PlanObservedWiringReview),('generated_wiring',schema.PlanGeneratedWiringReview)]:
        data[key]=[{k:v for k,v in item.items() if k in model.model_fields} for item in saved.get(key,[])]
    data.update(candidate_run_id=run.candidate_run_id,expected_revision_number=review.revision_number,review_complete=False,approved_for_layout=False,dataset_approval=None,evidence_notes='BOM captured from an Admin-approved saved draft.')
    return schema.PlanReviewRequest.model_validate(data)


def shown_quantity(quantity,unit):
    """Metres to two decimals, whole counts without a decimal point (panel audit A-14).
    Display only: line totals are computed from the unrounded quantity."""
    value=Decimal(str(quantity))
    if unit=='meter':return str(value.quantize(Decimal('.01'),rounding=ROUND_HALF_UP))
    return str(value.quantize(Decimal(1))) if value==value.to_integral_value() else str(value.normalize())


def summary(rows):
    """Combine captured purchases by floor, SKU and captured price; no live repricing."""
    from app.services.bom_export import supplier_rows
    values=[dict(row) for row in rows]
    packages={}
    for row in values:
        if row.get('line_total') is not None and row.get('unit') in ('roll','length') and row.get('purchase_meters_per_unit') and row.get('measured_meters') is not None:
            key=(row.get('floor_id'),row.get('material_id'),row['unit'],row.get('currency'),str(row.get('unit_price')),str(row['purchase_meters_per_unit']))
            packages.setdefault(key,[]).append(row)
    for group in packages.values():
        metres=sum((Decimal(str(row['measured_meters'])) for row in group),Decimal(0))
        quantity=(metres/Decimal(str(group[0]['purchase_meters_per_unit']))).to_integral_value(rounding=ROUND_CEILING)
        for index,row in enumerate(group):
            row['quantity']=quantity if index==0 else Decimal(0)
            row['line_total']=row['quantity']*Decimal(str(row['unit_price']))
    totals={}
    items=[]
    for cat,name,brand,code,spec,qty,unit,price,currency,amount in supplier_rows(values):
        items.append(dict(category=cat,name=name,brand=brand,item_number=code,specification=spec,quantity=shown_quantity(qty,unit) if unit!='source pixel' else None,unit=unit if unit!='source pixel' else 'Not measured',unit_price=str(price) if price!='' else None,currency=currency or None,cost=str(amount) if amount!='' else None))
        if amount!='' and currency:totals[currency]=totals.get(currency,Decimal(0))+amount
    incomplete=any(row.get('line_total') is None or row.get('missing_vertical_inputs') or row.get('trace_incomplete') or row.get('assembly_scope_incomplete') or row.get('scale_approved') is False for row in values)
    estimated=any(row.get('estimated') for row in values)
    currency=next(iter(totals)) if len(totals)==1 else None
    # Said to the Client only when it is so, and never added to a list that was approved before.
    guessed={'conduit_fill_estimated':True} if any(row.get('conduit_fill_estimated') for row in values) else {}
    return dict(guessed,kind='approved_bom',items=items,totals={key:str(value) for key,value in totals.items()},currency=currency,total=str(totals[currency]) if currency else None,incomplete=incomplete,estimated=estimated)


CAPTURED_FIELDS={'kind','name','material_kind','material_id','material_name','material_code','brand','product_identity','client_product_name','client_product_code','client_product_brand','client_product_specification','material_category','layout_category','quantity','unit','unit_price','currency','line_total','floor_id','floor_plan_id','purchase_meters_per_unit','measured_meters','estimated','conduit_fill_estimated','scale_approved','trace_incomplete','assembly_scope_incomplete','missing_vertical_inputs','conductor_count','conductor_count_assumed','wire_quantity_basis','route_meters'}


def capture_plan(db,admin,project_id,review_id):
    """The BOM rows captured for one saved draft revision, as publishing stores them."""
    from app.services.draft_bom_service import planning_bom
    from app.services.interpretation_records import PlanInterpretationError,_review_document
    review=db.get(Review,review_id)
    run=db.get(Run,review.interpretation_run_id)
    try:
        # Use this saved draft directly. Canonical-layout lookup is unrelated
        # and its legacy failure handler can roll back an approval transaction.
        planning=planning_bom(db,admin,project_id,components=[],layouts=[],floor_plan_id=run.floor_plan_id,processing_job_id=run.processing_job_id,draft_preview=preview(review,run),saved_version=_review_document(review))
    except (ValueError,PlanInterpretationError):
        raise HTTPException(422,'Open the saved proposal in its workspace and save its current revision before publishing the BOM.') from None
    from app.services.approved_draft_presentation import current_sizes
    # The sizes these quantities were measured with, so the Client's 3D view keeps them too.
    return dict(review_id=review_id,floor_plan_id=run.floor_plan_id,sizes=current_sizes(db,run),source_items=[{k:v for k,v in item.items() if k in CAPTURED_FIELDS} for item in planning['items']])


def gaps(rows):
    """Rows left out of the priced subtotal: no price, or quantities not measured."""
    unmeasured=lambda row:bool(row.get('missing_vertical_inputs') or row.get('trace_incomplete') or row.get('assembly_scope_incomplete') or row.get('scale_approved') is False)
    return dict(unpriced_count=sum(1 for row in rows if row.get('line_total') is None and not unmeasured(row)),
                unmeasured_count=sum(1 for row in rows if unmeasured(row)))


def plan_preview(db,admin,project_id,review_id):
    """What approving this revision would add to the Client's BOM. Writes nothing."""
    rows=json.loads(json.dumps(capture_plan(db,admin,project_id,review_id)['source_items'],default=str))
    estimate=summary(rows)
    return dict(items=estimate['items'],total=estimate['total'],currency=estimate['currency'],totals=estimate['totals'],
                incomplete=estimate['incomplete'],estimated=estimate['estimated'],item_count=len(estimate['items']),**gaps(rows))


def publish(db,admin,project_id,*,refresh_prices=False,require_site_visit=True):
    from app.services.approved_draft_presentation import approved_drafts
    from app.services.activity_log import record
    if require_site_visit:
        from app.services.site_visit_service import require_completed_visit
        require_completed_visit(db,project_id)
    drafts=approved_drafts(db,project_id)
    if not drafts:raise HTTPException(422,'Approve a saved Designer proposal first.')
    previous=latest(db,project_id)
    previous_plans={p['review_id']:p for p in (previous or {}).get('plans',[])}
    plans=[]
    for draft in drafts:
        review_id=int(draft['id'].removeprefix('review-'))
        if not refresh_prices and review_id in previous_plans:
            plans.append(previous_plans[review_id]);continue
        plans.append(capture_plan(db,admin,project_id,review_id))
    # Normalize Decimals before comparing against an earlier serialized revision.
    plans=json.loads(json.dumps(plans,default=str))
    from app.models.client_workflow import ProjectPublication
    from sqlalchemy import func
    after_formal=db.scalar(select(func.max(ProjectPublication.id)).where(ProjectPublication.project_id==project_id)) or 0
    bom=lambda listed:[{key:value for key,value in plan.items() if key!='sizes'} for plan in listed or []]
    if previous and bom(previous.get('plans'))==bom(plans) and previous.get('after_formal_publication_id',0)==after_formal:return previous
    estimate=summary([row for plan in plans for row in plan['source_items']])
    record(db,admin,ACTION,'project',project_id,'Published the approved project BOM with captured quantities and prices.')
    db.flush()
    action=db.scalar(select(AdminActivity).where(AdminActivity.actor_id==admin.id,AdminActivity.action==ACTION,AdminActivity.target_id==project_id).order_by(AdminActivity.id.desc()).limit(1))
    estimate.update(id=f'approved-bom-{action.id}',version=action.id,calculated_at=datetime.now(timezone.utc).isoformat())
    result=dict(project_id=project_id,publication_id=action.id,after_formal_publication_id=after_formal,published_at=action.created_at.isoformat(),plans=plans,estimate=estimate)
    from app.models.client_workflow import DraftBomPublication
    db.add(DraftBomPublication(admin_activity_id=action.id,project_id=project_id,document=result))
    db.flush()
    return result
