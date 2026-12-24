import logging
from uuid import UUID
from fastapi import APIRouter, Depends, Request, File, Form, UploadFile, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.client_history import ClientHistoryEvent, ClientSiteVisit
from app.schemas.client_workflow import ManagedAccountCreate, ManagedAccountUpdate, AccountDelete, ProjectAllocation
from app.services.local_accounts import require_same_origin, create_client, create_account
from app.services.project_service import get_accessible_project
from app.services import client_workflow_service as service
from app.services.activity_log import record
from app.services.activity_presentation import readable_summary
from app.models.account_security import AdminActivity
from app.models.client_workflow import AccountAccess
from app.services.layout_materials import LayoutType

router = APIRouter(prefix='/api', tags=['client workflow'])
logger = logging.getLogger(__name__)

from app.services import client_intake_service as intake
from app.services import process_terms_service as process_terms


@router.get('/client/designers')
def preferred_designers(user: User = Depends(require_roles('CLIENT')), db: Session = Depends(get_db)):
    return intake.designers(db)


@router.get('/client/process-terms')
def client_process_terms(user: User = Depends(require_roles('CLIENT')), db: Session = Depends(get_db)):
    """The process and terms a new request must agree to; version is null while none is saved (T2.2)."""
    return process_terms.client_view(process_terms.current(db))


@router.get('/admin/process-terms')
def admin_process_terms(user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    return process_terms.admin_view(db)


@router.post('/admin/process-terms', status_code=201)
def save_process_terms(data: process_terms.ProcessTermsCreate, request: Request,
                       user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    """Save a new version; earlier versions stay as proof of what Clients agreed to."""
    require_same_origin(request)
    return process_terms.save(db, user, data)


@router.post('/client/projects', status_code=201)
def submit_project(data: intake.ClientProjectRequest, request: Request,
                   user: User = Depends(require_roles('CLIENT')), db: Session = Depends(get_db)):
    require_same_origin(request)
    project = intake.submit(db,user,data)
    return {'id':project.id,'name':project.name,'intake_status':'pending_admin'}


@router.get('/client/projects/{project_id}/request')
def client_request(project_id:int,user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    """The request's details, the Admin's return note, and whether the Client may edit it (T3.1b)."""
    return intake.request_details(db,user,project_id)


@router.put('/client/projects/{project_id}/request')
def resubmit_request(project_id:int,data:intake.ClientRequestDetails,request:Request,
                     user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    """Edit a request the Admin returned and send it again; any other time returns 409."""
    require_same_origin(request)
    return intake.resubmit(db,user,project_id,data)


@router.get('/client/projects/{project_id}/quotations')
def client_quotations(project_id:int,user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    """Published quotation versions of the Client's own project, newest first (T3.3)."""
    from app.services.quotation_service import client_quotations as published
    return published(db,user,project_id)


@router.get('/client/projects/{project_id}/bid-summary')
def client_bid_summary(project_id:int,user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    """The finalized bid's amounts once its quotation version is published (T3.4b); no rates."""
    from app.services.client_intake_service import own_project
    from app.services.bid_finalization_service import summary
    return summary(db,'CLIENT',own_project(db,user,project_id).id)


@router.get('/client/projects/{project_id}/site-visits',response_model=list[ClientSiteVisit])
def client_site_visits(project_id:int,user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    """Every visit to the Client's own project, newest first, without the internal notes."""
    from app.services.client_history_service import site_visits
    return site_visits(db,user,project_id)


@router.get('/client/projects/{project_id}/timeline',response_model=list[ClientHistoryEvent])
def client_history(project_id:int,user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    """What happened on the Client's own project, newest first: only what they were shown or did."""
    from app.services.client_history_service import history
    return history(db,user,project_id)


@router.get('/client/projects/{project_id}/files')
def submitted_files(project_id:int,user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    return intake.submission_files(db,user,project_id)


@router.post('/client/projects/{project_id}/floor-plans',status_code=201)
async def endorse_file(project_id:int,request:Request,file:UploadFile=File(...),request_id:UUID=Form(...),floor_id:int|None=Form(default=None,gt=0),
                       layout_types:list[LayoutType]|None=Form(default=None,min_length=1,max_length=3),
                       user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    require_same_origin(request)
    from app.core.config import get_upload_directory,get_max_upload_size_bytes
    from app.services.upload_validation import UploadValidationError
    from app.services.floor_plan_storage import FloorPlanStorageError
    from app.schemas.floor_plan import FloorPlanUploadResponse
    try:
        limit=get_max_upload_size_bytes(request.app.state.settings)
        plan=intake.upload(db,user,project_id,floor_id,await file.read(limit+1),file.filename or '',file.content_type or '',
            get_upload_directory(request.app.state.settings),limit,request_id,layout_types=layout_types)
        return FloorPlanUploadResponse.model_validate(plan)
    except UploadValidationError as error:
        raise HTTPException(422,error.message) from None
    except FloorPlanStorageError:
        raise HTTPException(503,'The original could not be stored. Please retry this file.') from None
    finally:
        await file.close()


@router.post('/client/projects/{project_id}/floor-plans/all',status_code=201)
async def endorse_all_layouts(project_id:int,request:Request,request_id:UUID=Form(...),floor_id:int|None=Form(default=None,gt=0),
                              lighting_file:UploadFile|None=File(default=None),power_file:UploadFile|None=File(default=None),
                              data_file:UploadFile|None=File(default=None),
                              user:User=Depends(require_roles('CLIENT')),db:Session=Depends(get_db)):
    """T2.4 "All": lighting, power and data files for one floor, saved together or not at all."""
    require_same_origin(request)
    from app.core.config import get_upload_directory,get_max_upload_size_bytes
    from app.services.upload_validation import UploadValidationError
    from app.services.floor_plan_storage import FloorPlanStorageError
    from app.schemas.floor_plan import FloorPlanUploadResponse
    given={'lighting':lighting_file,'power':power_file,'data':data_file}
    try:
        limit=get_max_upload_size_bytes(request.app.state.settings)
        files={layout:(await upload.read(limit+1),upload.filename or '',upload.content_type or '')
               for layout,upload in given.items() if upload is not None}
        plans=intake.upload_all(db,user,project_id,floor_id,files,get_upload_directory(request.app.state.settings),limit,request_id)
        return {'project_floor_id':plans[0].project_floor_id,'plans':[
            dict(FloorPlanUploadResponse.model_validate(plan).model_dump(),layout_type=layout)
            for layout,plan in zip(intake.ALL_LAYOUTS,plans)]}
    except UploadValidationError as error:
        raise HTTPException(422,error.message) from None
    except FloorPlanStorageError:
        raise HTTPException(503,'The originals could not be stored. Nothing was saved; please retry all three files.') from None
    finally:
        for upload in given.values():
            if upload is not None:await upload.close()


@router.get('/admin/accounts')
def accounts(user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    return [service.account_summary(db, x) for x in db.scalars(select(User).outerjoin(AccountAccess, AccountAccess.user_id == User.id)
        .where((AccountAccess.disabled.is_(False)) | (AccountAccess.user_id.is_(None)))
        .options(joinedload(User.role)).order_by(User.display_name.is_(None), User.display_name, User.id)).all()]


@router.get('/admin/activity')
def activity(user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    rows = db.scalars(select(AdminActivity).order_by(AdminActivity.id.desc()).limit(200)).all()
    actors = {person.id: person.display_name or person.email or 'VED user' for person in db.scalars(select(User).where(User.id.in_({row.actor_id for row in rows})))}
    return [{'id': x.id, 'action': x.action, 'target_type': x.target_type, 'target_id': x.target_id,
             'actor_id': x.actor_id, 'actor_name': actors.get(x.actor_id, 'Former VED user'), 'summary': readable_summary(x), 'created_at': x.created_at} for x in rows]


@router.post('/admin/clients', status_code=201)
def new_client(data: ManagedAccountCreate, request: Request, user: User = Depends(require_roles('ADMIN')),
               db: Session = Depends(get_db)):
    require_same_origin(request)
    client = create_client(db, data)
    db.flush()
    result = service.account_summary(db, client)
    record(db, user, 'USER_CREATED', 'user', client.id, 'Created a Client account.')
    db.commit()
    logger.info('CLIENT_CREATED user_id=%s admin_id=%s', client.id, user.id)
    return result


@router.post('/admin/accounts', status_code=201)
def new_account(data: ManagedAccountCreate, request: Request, user: User = Depends(require_roles('ADMIN')),
                db: Session = Depends(get_db)):
    require_same_origin(request)
    account = create_account(db, data)
    db.flush()
    result = service.account_summary(db, account)
    record(db, user, 'USER_CREATED', 'user', account.id, f'Created a {result["role"].title()} account.')
    db.commit()
    logger.info('USER_CREATED user_id=%s admin_id=%s role=%s', account.id, user.id, result['role'])
    return result


@router.put('/admin/accounts/{user_id}')
def edit_account(user_id: int, data: ManagedAccountUpdate, request: Request,
                 user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    require_same_origin(request)
    result = service.update_account(db, user_id, data, user)
    record(db, user, 'USER_UPDATED', 'user', user_id, 'Updated user profile or account access.')
    db.commit()
    logger.info('USER_UPDATED user_id=%s admin_id=%s', user_id, user.id)
    return result


@router.delete('/admin/accounts/{user_id}')
def delete_account(user_id: int, data: AccountDelete, request: Request,
                   user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    require_same_origin(request)
    result = service.update_account(db, user_id, data, user, deleting=True)
    record(db, user, 'USER_REMOVED', 'user', user_id, 'Deleted sign-in details, linked identities and recovery addresses. Saved work and authorship ID retained.')
    db.commit()
    logger.info('USER_ACCESS_REMOVED user_id=%s admin_id=%s', user_id, user.id)
    return result


@router.put('/projects/{project_id}/assignment')
def assign(project_id: int, data: ProjectAllocation, request: Request,
           user: User = Depends(require_roles('ADMIN')), db: Session = Depends(get_db)):
    require_same_origin(request)
    project = get_accessible_project(db, current_user=user, project_id=project_id)
    service.allocate(db, project, data, user)
    record(db, user, 'PROJECT_ASSIGNED', 'project', project_id, 'Changed Client and Designer assignment.')
    db.commit()
    logger.info('PROJECT_ASSIGNED project_id=%s admin_id=%s', project.id, user.id)
    return {'status': 'saved'}


@router.get('/client/projects')
def portal(user: User = Depends(require_roles('CLIENT')), db: Session = Depends(get_db)):
    return service.client_projects(db, user)


@router.post('/projects/{project_id}/approved-bom')
def publish_approved_bom(project_id:int,request:Request,user:User=Depends(require_roles('ADMIN')),db:Session=Depends(get_db)):
    require_same_origin(request)
    from app.models import Project
    get_accessible_project(db,current_user=user,project_id=project_id)
    db.commit()  # a fresh snapshot after the lock, so a decision made while waiting is seen (T4.1)
    db.scalar(select(Project).where(Project.id==project_id).with_for_update())
    from app.services.approved_bom_publication import latest,publish
    before=latest(db,project_id)
    result=publish(db,user,project_id,refresh_prices=True)
    if before and result['publication_id']!=before['publication_id']:
        from app.services.client_decision_service import bom_replaced
        bom_replaced(db,project_id,user)
    db.commit()
    return {'published_at':result['published_at'],'estimate':result['estimate']}


@router.get('/projects/{project_id}/approved-bom')
def approved_bom(project_id:int,user:User=Depends(require_roles('ADMIN','DESIGNER')),db:Session=Depends(get_db)):
    """The approved BOM the Client currently sees, read-only for project staff."""
    get_accessible_project(db,current_user=user,project_id=project_id)
    from app.services.approved_bom_publication import latest
    cost=latest(db,project_id,verify_approvals=True)
    from app.services.client_decision_service import plan_decision
    return {'published_at':cost['published_at'] if cost else None,'estimate':cost['estimate'] if cost else None,'decision':plan_decision(db,cost)}


@router.get('/client/projects/{project_id}/publication')
def publication(project_id: int, user: User = Depends(require_roles('CLIENT')), db: Session = Depends(get_db)):
    from app.services.legend_glyph_service import publication_artwork
    return publication_artwork(db, service.client_publication(db, user, project_id))
