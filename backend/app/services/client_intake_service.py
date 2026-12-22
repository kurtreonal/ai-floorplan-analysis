"""Client submissions are originals for Admin review, never designer publications."""
from uuid import UUID
from decimal import Decimal
import hashlib
import json
from fastapi import HTTPException
from pydantic import Field, field_validator, model_validator
from sqlalchemy import select
from app.models import User, Project, ProjectFloor, FloorPlan
from app.models.client_workflow import ProjectAssignment
from app.schemas.project import ProjectMetadata, BlueprintAvailability, not_in_past, require_service_selection
from app.services.local_accounts import account_enabled, credential_for
from app.services.activity_log import record
from app.services.intake_schema import details,require_fields


class ClientRequestDetails(ProjectMetadata):
    """The fields a Client request requires; also the body of a returned request's edit (T3.1b)."""
    blueprint_availability: BlueprintAvailability
    allocated_budget: Decimal=Field(ge=0,max_digits=14,decimal_places=2)
    name: str = Field(min_length=1, max_length=255)
    contact_number: str = Field(min_length=7, max_length=64, pattern=r'^[+0-9() .\-]+$')
    location: str = Field(min_length=1, max_length=500)
    # The process and terms version the Client agreed to (T2.2); checked against the current one.
    terms_version: int | None = Field(default=None, gt=0)

    @model_validator(mode='after')
    def service_selection(self):
        return require_service_selection(self)


class ClientProjectRequest(ClientRequestDetails):
    preferred_designer_id: int | None = Field(default=None, gt=0)
    request_id: UUID

    @field_validator('preferred_start_date')
    @classmethod
    def start_date_not_past(cls, value):
        return not_in_past(value)


def designers(db):
    from app.models.role import Role
    return [{'id':u.id,'name':u.display_name} for u in db.scalars(select(User).join(Role)
        .where(Role.name=='DESIGNER').order_by(User.display_name)).all()
        if account_enabled(db,u.id) and credential_for(db,u.id)]


def own_project(db, client, project_id, *, pending=False):
    project = db.scalar(select(Project).join(ProjectAssignment).where(Project.id==project_id,
        ProjectAssignment.client_id==client.id, Project.status!='archived').with_for_update())
    if project is None: raise HTTPException(404,'Project not found.')
    assignment = db.get(ProjectAssignment,project_id)
    if pending and details(db,assignment,'intake_details').get('status')!='pending_admin':
        raise HTTPException(409,'Admin has assigned this project. Contact Admin to submit additional files.')
    return project


def submit(db, client, data):
    require_fields(db,(ProjectAssignment,'intake_details'),(FloorPlan,'display_name'))
    db.scalar(select(User).where(User.id==client.id).with_for_update())
    fingerprint=hashlib.sha256(json.dumps(data.model_dump(mode='json',exclude={'terms_version'}),sort_keys=True).encode()).hexdigest()
    for assignment in db.scalars(select(ProjectAssignment).where(ProjectAssignment.client_id==client.id)).all():
        if details(db,assignment,'intake_details').get('request_id')==str(data.request_id):
            if details(db,assignment,'intake_details').get('request_hash')!=fingerprint:
                raise HTTPException(409,'This request was already received with different details. Open the existing request instead.')
            return db.get(Project,assignment.project_id)
    if data.preferred_designer_id and data.preferred_designer_id not in {u['id'] for u in designers(db)}:
        raise HTTPException(422,'Choose an available preferred designer.')
    from app.services import process_terms_service as process_terms
    terms=process_terms.require_agreement(db,data.terms_version)
    from app.models.role import Role
    admin = next((u for u in db.scalars(select(User).join(Role).where(Role.name=='ADMIN').order_by(User.id)).all()
                  if account_enabled(db,u.id)),None)
    if not admin: raise HTTPException(503,'An Admin account is needed to receive your submission.')
    project = Project(owner_id=admin.id, client_name=client.display_name,
        **data.model_dump(exclude={'request_id','terms_version','preferred_designer_id','service_types','service_category','service_scopes','client_name','layout_type','allocated_budget'}))
    db.add(project); db.flush()
    db.add(ProjectAssignment(project_id=project.id,client_id=client.id,created_by_user_id=client.id,
        intake_details={'status':'pending_admin','preferred_designer_id':data.preferred_designer_id,
            'service_category':data.service_category,'service_scopes':data.service_scopes,'layout_type':data.layout_type,'allocated_budget':str(data.allocated_budget.quantize(Decimal('.01'))),'request_id':str(data.request_id),'request_hash':fingerprint}))
    record(db,client,'CLIENT_PROJECT_SUBMITTED','project',project.id,'Client endorsed a new project for Admin review.')
    from app.services import project_workflow_service as workflow
    requested=db.get(User,data.preferred_designer_id) if data.preferred_designer_id else None
    workflow.record(db,project.id,'submitted',client,f'Client submitted a project request and asked for {requested.display_name}.' if requested
        else 'Client submitted a project request with no Designer preference.')
    process_terms.record_agreement(db,client,project.id,terms)
    db.commit()
    return project


def submission_files(db,client,project_id):
    require_fields(db,(ProjectAssignment,'intake_details'),(FloorPlan,'display_name'))
    own_project(db,client,project_id)
    floors=db.scalars(select(ProjectFloor).where(ProjectFloor.project_id==project_id).order_by(ProjectFloor.sort_order,ProjectFloor.id)).all()
    from app.services.plan_naming_service import plan_name
    return [{'id':f.id,'name':f.name,'plans':[{'id':p.id,'display_name':p.display_name,'name':plan_name(db,p,p.display_name),
        'original_filename':p.original_filename} for p in db.scalars(select(FloorPlan).where(FloorPlan.project_floor_id==f.id)).all()]} for f in floors]


def upload(db,client,project_id,floor_id,content,filename,mime,upload_directory,max_size,request_id,*,layout_types=None):
    require_fields(db,(ProjectAssignment,'intake_details'),(FloorPlan,'display_name'))
    own_project(db,client,project_id,pending=True)
    assignment=db.get(ProjectAssignment,project_id)
    uploads=dict((assignment.intake_details or {}).get('uploads',{}))
    fingerprint=hashlib.sha256(content).hexdigest()
    previous=uploads.get(str(request_id))
    if previous:
        if previous['hash']!=fingerprint or previous['floor_id']!=floor_id or previous.get('layout_types')!=layout_types:raise HTTPException(409,'Retry this upload with its original file, floor and layout types.')
        return db.get(FloorPlan,previous['id'])
    if len(uploads)>=100:raise HTTPException(422,'This request already contains 100 files. Contact Admin for additional plans.')
    from app.services.service_taxonomy import require_allowed_layouts
    require_allowed_layouts(db,project_id,layout_types)
    floor=db.scalar(select(ProjectFloor).where(ProjectFloor.id==floor_id,ProjectFloor.project_id==project_id)) if floor_id else None
    if floor_id and floor is None: raise HTTPException(404,'Floor not found in this project.')
    if floor is None:
        floors=db.scalars(select(ProjectFloor).where(ProjectFloor.project_id==project_id)).all()
        floor=ProjectFloor(project_id=project_id,name=f'Pending floor {len(floors)+1}',sort_order=len(floors))
        db.add(floor);db.flush()
    # The common storage service validates content, owns file cleanup and commits.
    from app.services.floor_plan_storage import store_floor_plan_upload
    record(db,client,'CLIENT_PLAN_ENDORSED','project',project_id,'Original floor-plan file sent for Admin review.')
    def bind(plan):
        uploads[str(request_id)]={'id':plan.id,'hash':fingerprint,'floor_id':floor_id,'layout_types':layout_types}
        assignment.intake_details={**(assignment.intake_details or {}),'uploads':uploads}
        if layout_types:
            from app.services.plan_material_setup import initialize_plan
            initialize_plan(db,client,project_id,plan,layout_types)
    return store_floor_plan_upload(db,project_floor_id=floor.id,filename=filename,declared_mime_type=mime,
        content=content,upload_directory=upload_directory,max_file_size_bytes=max_size,actor_user_id=client.id,on_stored=bind)


ALL_LAYOUTS=('lighting','power','data')


def upload_all(db,client,project_id,floor_id,files,upload_directory,max_size,request_id):
    """T2.4 "All": one lighting, one power and one data file for one floor, saved together or not at all.

    files: {layout: (content, filename, mime)} with exactly the three layouts.
    """
    if sorted(files)!=sorted(ALL_LAYOUTS):
        raise HTTPException(422,'"All" needs exactly three files: lighting, power and data.')
    require_fields(db,(ProjectAssignment,'intake_details'),(FloorPlan,'display_name'))
    own_project(db,client,project_id,pending=True)
    assignment=db.get(ProjectAssignment,project_id)
    uploads=dict((assignment.intake_details or {}).get('uploads',{}))
    hashes={layout:hashlib.sha256(files[layout][0]).hexdigest() for layout in ALL_LAYOUTS}
    previous=uploads.get(str(request_id))
    if previous:
        if previous.get('hashes')!=hashes or previous['floor_id']!=floor_id:
            raise HTTPException(409,'Retry this upload with its original files and floor.')
        return [db.get(FloorPlan,plan_id) for plan_id in previous['ids']]
    if len(uploads)>=100:raise HTTPException(422,'This request already contains 100 files. Contact Admin for additional plans.')
    from app.services.service_taxonomy import require_allowed_layouts
    require_allowed_layouts(db,project_id,list(ALL_LAYOUTS))
    floor=db.scalar(select(ProjectFloor).where(ProjectFloor.id==floor_id,ProjectFloor.project_id==project_id)) if floor_id else None
    if floor_id and floor is None: raise HTTPException(404,'Floor not found in this project.')
    if floor is None:
        floors=db.scalars(select(ProjectFloor).where(ProjectFloor.project_id==project_id)).all()
        floor=ProjectFloor(project_id=project_id,name=f'Pending floor {len(floors)+1}',sort_order=len(floors))
        db.add(floor);db.flush()
    from app.services.floor_plan_storage import store_floor_plan_uploads
    record(db,client,'CLIENT_PLAN_ENDORSED','project',project_id,'Original lighting, power and data floor-plan files sent together for Admin review.')
    def bind(plans):
        from app.services.plan_material_setup import initialize_plan
        for layout,plan in zip(ALL_LAYOUTS,plans):
            initialize_plan(db,client,project_id,plan,[layout])
        uploads[str(request_id)]={'ids':[plan.id for plan in plans],'hashes':hashes,'floor_id':floor_id,'layout_types':list(ALL_LAYOUTS)}
        assignment.intake_details={**(assignment.intake_details or {}),'uploads':uploads}
    # The storage service validates every file first, then commits all three or none. Any
    # failure also drops the floor created above, so nothing partial is left (T2.4).
    try:
        return store_floor_plan_uploads(db,project_floor_id=floor.id,
            files=[(files[layout][1],files[layout][2],files[layout][0]) for layout in ALL_LAYOUTS],
            upload_directory=upload_directory,max_file_size_bytes=max_size,actor_user_id=client.id,on_stored=bind)
    except Exception:
        db.rollback()
        raise


# T3.1b: a request the Admin returned is editable by its Client only, until sent again.
EDITABLE=('name','location','contact_number','preferred_start_date','blueprint_availability')


def request_details(db,client,project_id):
    require_fields(db,(ProjectAssignment,'intake_details'))
    project=own_project(db,client,project_id)
    intake=details(db,db.get(ProjectAssignment,project_id),'intake_details')
    from app.services.service_taxonomy import selection
    from app.services.project_budget import allocated
    from app.services import project_workflow_service as workflow
    category,scopes=selection(project,intake)
    editable=intake.get('status')=='pending_admin' and workflow.current_stage(db,project_id)=='returned_to_client'
    from app.services import process_terms_service as process_terms
    terms=process_terms.to_agree(db,project_id) if editable else None
    returned=workflow.return_notes(db,[project_id]).get(project_id)
    return {'id':project.id,**{key:getattr(project,key) for key in EDITABLE},'service_category':category,'service_scopes':scopes,
            'allocated_budget':allocated(db,project_id),'return_note':returned,
            'editable':editable,
            # Set only when the text changed since this request was agreed to (T2.2).
            'terms_to_agree':process_terms.client_view(terms) if terms else None}


def resubmit(db,client,project_id,data):
    require_fields(db,(ProjectAssignment,'intake_details'))
    project=own_project(db,client,project_id,pending=True)
    from app.services import project_workflow_service as workflow
    if workflow.current_stage(db,project_id)!='returned_to_client':
        raise HTTPException(409,'Only a request the Admin returned to you can be edited.')
    if data.preferred_start_date!=project.preferred_start_date:
        try:not_in_past(data.preferred_start_date)
        except ValueError as error:raise HTTPException(422,str(error)) from None
    from app.services import process_terms_service as process_terms
    terms=process_terms.require_agreement(db,data.terms_version,project_id)
    for key in EDITABLE:setattr(project,key,getattr(data,key))
    assignment=db.get(ProjectAssignment,project_id)
    assignment.intake_details={**(assignment.intake_details or {}),'service_category':data.service_category,
        'service_scopes':data.service_scopes,'allocated_budget':str(data.allocated_budget.quantize(Decimal('.01')))}
    record(db,client,'CLIENT_REQUEST_RESUBMITTED','project',project_id,'Client updated the returned request and sent it again.')
    workflow.record(db,project_id,'submitted',client,'Client updated the request and sent it again.')
    process_terms.record_agreement(db,client,project_id,terms)
    db.commit()
    return request_details(db,client,project_id)
