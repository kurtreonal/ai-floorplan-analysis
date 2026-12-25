"""Assignments and immutable, Admin-approved client publications."""
from fastapi import HTTPException
from sqlalchemy import delete, select, update

from app.models import User, Project, LayoutVersion
from app.models.estimate import Estimate, EstimateItem
from app.models.client_workflow import LocalCredential, ProjectAssignment, ProjectPublication
from app.repositories.user_repository import find_user_by_id_with_role
from app.services.local_accounts import account_enabled, access_for, invalidate_sessions, hash_password, credential_for
from app.repositories.user_repository import find_role_by_name
from app.services.intake_schema import details,require_fields


def account_summary(db, user):
    credential = db.get(LocalCredential, user.id)
    access = access_for(db, user.id)
    from app.models.client_workflow import LinkedIdentity
    linked = db.scalar(select(LinkedIdentity.id).where(LinkedIdentity.user_id == user.id).limit(1))
    return {'id': user.id, 'display_name': user.display_name, 'email': user.email,
            **details(db,user,'profile_details'),
            'label': user.display_name or (credential.username if credential else None) or user.email or f'{user.role.name.title()} #{user.id}',
            'role': user.role.name, 'username': credential.username if credential else None,
            'disabled': bool(access and access.disabled), 'revision': access.session_revision if access else 0,
            'google_linked': bool(linked or (user.role.name == 'ADMIN' and user.oauth_provider != 'local')),
            'assigned_projects': len(db.scalars(select(Project.id).where(Project.status != 'archived',
                Project.owner_id == user.id)).all()) + len(db.scalars(select(ProjectAssignment.project_id)
                    .join(Project, Project.id == ProjectAssignment.project_id)
                    .where(Project.status != 'archived', ProjectAssignment.client_id == user.id)).all())}


def update_account(db, user_id, data, admin, *, deleting=False):
    if not deleting:require_fields(db,(User,'profile_details'))
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if not user:
        raise HTTPException(404, 'User not found.')
    access = access_for(db, user_id)
    if data.expected_revision != (access.session_revision if access else 0):
        raise HTTPException(409, 'This account changed. Reload the list before editing again.')
    if user_id == admin.id or user.role.name == 'ADMIN':
        raise HTTPException(409, 'Administrator accounts are protected. Use your own Sign-in methods to change your credentials.')
    if not deleting:
        if data.role == 'ADMIN':
            raise HTTPException(422, 'This screen creates and manages Designer and Client roles only.')
        summary = account_summary(db, user)
        if data.role != user.role.name and summary['assigned_projects']:
            raise HTTPException(409, 'Reassign this user’s active projects before changing their role.')
        role = find_role_by_name(db, name=data.role)
        if not role:
            raise HTTPException(422, 'Choose an available role.')
        credential = db.get(LocalCredential, user_id)
        from app.services.local_accounts import require_free_address
        require_free_address(db, data.email if (data.email or '').strip().lower() != (user.email or '').strip().lower() else None,
                             data.username if '@' in (data.username or '') and not (credential and credential.username == data.username) else None,
                             exclude_user_id=user_id)
        if data.username:
            from app.services.local_accounts import username_taken
            if username_taken(db,data.username,exclude_user_id=user_id):
                raise HTTPException(409, 'This username is already in use.')
            if credential is None:
                if not data.password:
                    raise HTTPException(422, 'Provide an initial password to activate this existing account.')
                credential = LocalCredential(user_id=user_id, username=data.username, password_hash='')
                db.add(credential)
            credential.username = data.username
        elif data.password:
            raise HTTPException(422, 'Provide a username with the password.')
        if data.password:
            credential.password_hash = hash_password(data.password)
            credential.failed_attempts = 0
            credential.locked_until = None
            from app.services.local_accounts import record_password_change
            record_password_change(db, admin, user_id)
        if (data.email or '').strip().lower() != (user.email or '').strip().lower():
            # The old address must stop signing in here, and be free for its real owner.
            from app.models.account_security import AccountEmail
            db.execute(update(AccountEmail).where(AccountEmail.user_id == user_id, AccountEmail.email != (data.email or '').strip().lower())
                       .values(verified=False, primary=False))
        user.display_name, user.email, user.role_id = data.display_name, data.email, role.id
        user.profile_details = {key:getattr(data,key) for key in ('first_name','middle_name','last_name','phone_number','location')}
        user.role = role
    access = invalidate_sessions(db, user_id, admin.id)
    access.disabled = True if deleting else data.disabled
    if deleting:
        # Preserve the authorship key, not reusable sign-in/profile information.
        from app.models.client_workflow import LinkedIdentity
        from app.models.account_security import EmailChallenge, TrustedDevice, AccountEmail
        for model in (EmailChallenge, TrustedDevice, AccountEmail, LinkedIdentity, LocalCredential):
            db.execute(delete(model).where(model.user_id == user_id))
        user.display_name, user.email = f'Removed user #{user_id}', None
        from app.services.intake_schema import available
        if available(db,User,'profile_details'):user.profile_details = None
        user.avatar_url = None
        user.oauth_provider, user.oauth_subject = 'removed', f'removed-{user_id}'
    from app.services.local_accounts import flush_credentials
    flush_credentials(db)
    return account_summary(db, user)


def allocate(db, project, data, admin):
    if admin.role.name!='ADMIN':raise HTTPException(403,'Only Admin can edit the allocated budget.')
    db.scalar(select(Project).where(Project.id==project.id).with_for_update().execution_options(populate_existing=True))
    from app.services.project_budget import allocated
    from app.schemas.project import ProjectResponse
    current=ProjectResponse.model_validate(project)
    intake=details(db,db.get(ProjectAssignment,project.id),'intake_details')
    current.layout_type=intake.get('layout_type')
    current.designer_instructions=intake.get('designer_instructions')
    current.service_types=intake.get('service_types') or ([project.service_type] if project.service_type else [])
    from app.services.service_taxonomy import selection
    current.service_category, current.service_scopes = selection(project, intake)
    current.allocated_budget=allocated(db,project.id)
    if data.expected_details_revision and data.expected_details_revision!=current.details_revision:
        assignment=db.get(ProjectAssignment,project.id)
        if current.allocated_budget is not None and assignment and intake.get('status')=='assigned' and assignment.client_id==data.client_id and project.owner_id==data.designer_id and (data.allocated_budget is None or data.allocated_budget==current.allocated_budget) and (data.blueprint_availability is None or data.blueprint_availability==project.blueprint_availability) and ('designer_instructions' not in data.model_fields_set or (data.designer_instructions or None)==intake.get('designer_instructions')):return
        raise HTTPException(409,'Project details changed. Reload before assigning or changing its budget.')
    budget=data.allocated_budget if data.allocated_budget is not None else allocated(db,project.id)
    if budget is None:raise HTTPException(422,'Enter an allocated budget before assigning this project.')
    availability=data.blueprint_availability or project.blueprint_availability
    if not availability:raise HTTPException(422,'Choose floor-plan availability before endorsing this project.')
    client = find_user_by_id_with_role(db, user_id=data.client_id)
    designer = find_user_by_id_with_role(db, user_id=data.designer_id)
    if not client or client.role.name != 'CLIENT' or not designer or designer.role.name != 'DESIGNER' or not account_enabled(db, client.id) or not account_enabled(db, designer.id):
        raise HTTPException(422, 'Select an existing client and designer.')
    if credential_for(db, client.id) is None or credential_for(db, designer.id) is None:
        raise HTTPException(422, 'Configure the client and designer username/password in Users before assigning them.')
    assignment = db.scalar(select(ProjectAssignment).where(ProjectAssignment.project_id==project.id).with_for_update().execution_options(populate_existing=True))
    if assignment is None:
        assignment = ProjectAssignment(project_id=project.id, client_id=client.id, created_by_user_id=admin.id)
        db.add(assignment)
    assignment.client_id = client.id
    previous_instructions = details(db, assignment, 'intake_details').get('designer_instructions')
    from app.services.intake_schema import available
    if available(db,ProjectAssignment,'intake_details'):assignment.intake_details = {**details(db,assignment,'intake_details'), 'status':'assigned','allocated_budget':str(budget), **({'designer_instructions':data.designer_instructions or None} if 'designer_instructions' in data.model_fields_set else {})}
    project.blueprint_availability=availability
    previous_owner=find_user_by_id_with_role(db,user_id=project.owner_id) if project.owner_id!=designer.id else None
    # Tell only a Designer who loses the project. A new Client request is owned by the
    # reviewing Admin until its first assignment, and PROJECT_ASSIGNED already audits that (A-15).
    if previous_owner is not None and previous_owner.role.name=='DESIGNER':
        from app.services.activity_log import record
        record(db,admin,'DESIGNER_ASSIGNMENT_CHANGED','user',project.owner_id,'Admin changed one of your project assignments. Your available projects have been updated.')
    project.owner_id = designer.id
    project.client_name = client.display_name
    db.flush()
    from app.services import project_workflow_service as workflow
    if workflow.current_stage(db, project.id) in workflow.BEFORE_DESIGN:
        requested = db.get(User, intake.get('preferred_designer_id')) if intake.get('preferred_designer_id') else None
        note = (f'Admin confirmed the requested Designer, {designer.display_name}.' if requested and requested.id == designer.id
                else f'Admin assigned {designer.display_name}; the Client asked for {requested.display_name}.' if requested
                else f'Admin assigned {designer.display_name}.')
        workflow.record(db, project.id, 'for_design', admin, note)
    if 'designer_instructions' in data.model_fields_set:
        from app.services.project_comments import capture
        capture(db, admin, assignment, previous=previous_instructions)


# Estimate-snapshot publication (layout versions + saved estimate) was retired on
# 18 December 2026 (panel audit A-01, decision D1): the Admin-approved draft BOM in
# approved_bom_publication is the only Client cost. Any older ProjectPublication rows
# stay readable below.


def client_projects(db, client):
    from app.services.project_budget import allocated
    from app.services.approved_draft_presentation import approved_drafts
    projects = db.scalars(select(Project).join(ProjectAssignment, ProjectAssignment.project_id == Project.id)
        .where(ProjectAssignment.client_id == client.id, Project.status != 'archived')
        .order_by(Project.updated_at.desc())).all()
    from app.services.approved_bom_publication import latest
    costs={};approved_projects=set();plans_to_decide=set()
    from app.services.client_decision_service import plan_can_decide
    from app.services.draft_approval_service import returned_after
    for project in projects:
        captured=latest(db,project.id,verify_approvals=True)
        publication=db.scalar(select(ProjectPublication).where(ProjectPublication.project_id==project.id).order_by(ProjectPublication.id.desc()).limit(1))
        if publication and returned_after(db,project.id,publication.approved_at):publication=None
        if publication or approved_drafts(db,project.id):approved_projects.add(project.id)
        if publication and (not captured or publication.id>captured.get('after_formal_publication_id',0)):
            estimate=db.get(Estimate,publication.estimate_id)
            costs[project.id]={'totals':{estimate.currency:str(estimate.total)},'estimated':False,'incomplete':False} if estimate else None
        else:
            costs[project.id]={key:captured['estimate'][key] for key in ('totals','estimated','incomplete')} if captured else None
            if plan_can_decide(db,captured):plans_to_decide.add(project.id)
    from app.services import project_workflow_service as workflow
    stages=workflow.current_stages(db,[x.id for x in projects])
    returned=workflow.return_details(db,[x.id for x in projects])
    from app.services.site_visit_service import next_visits
    upcoming=next_visits(db,[x.id for x in projects])
    from app.services.quotation_service import latest_published
    quoted=latest_published(db,[x.id for x in projects])
    from app.services.service_taxonomy import allowed_layout_types, selection
    return [{'id': x.id, 'name': x.name, 'location': x.location,'created_at':x.created_at,'blueprint_availability':x.blueprint_availability,
             'approved_bom':costs[x.id], 'allocated_budget':allocated(db,x.id),
             'intake_status':details(db,db.get(ProjectAssignment,x.id),'intake_details').get('status','assigned'),
             'workflow_stage':stages[x.id],'workflow_stage_label':workflow.LABELS[stages[x.id]],
             'allowed_layout_types':allowed_layout_types(selection(x,details(db,db.get(ProjectAssignment,x.id),'intake_details'))[1]),
             **returned[x.id],'next_site_visit':upcoming.get(x.id),'latest_quotation':quoted.get(x.id),
             'plan_can_decide':x.id in approved_projects and x.id in plans_to_decide,
             'approved': x.id in approved_projects, **designer_choice(db, x)}
            for x in projects]


def designer_choice(db, project):
    """The Designer the Client asked for and the one the Admin assigned (T2.3, panel item S9).
    A pending request is owned by the reviewing Admin, so nobody is assigned yet."""
    intake = details(db, db.get(ProjectAssignment, project.id), 'intake_details')
    requested = db.get(User, intake['preferred_designer_id']) if intake.get('preferred_designer_id') else None
    assigned = db.get(User, project.owner_id) if intake.get('status', 'assigned') != 'pending_admin' else None
    return {'requested_designer_name': requested.display_name if requested else None,
            'assigned_designer_name': assigned.display_name if assigned else None}


def client_publication(db, client, project_id):
    from app.services.project_budget import comparison
    project = db.scalar(select(Project).join(ProjectAssignment, ProjectAssignment.project_id == Project.id)
        .where(Project.id == project_id, ProjectAssignment.client_id == client.id, Project.status != 'archived'))
    if project is None:
        raise HTTPException(404, 'Project not found.')
    publication = db.scalar(select(ProjectPublication).where(ProjectPublication.project_id == project.id)
                           .order_by(ProjectPublication.id.desc()).limit(1))
    from app.services.draft_approval_service import returned_after
    if publication and returned_after(db,project_id,publication.approved_at):publication=None
    from app.services.approved_bom_publication import latest
    cost=latest(db,project_id,verify_approvals=True)
    if publication is None or cost and publication.id<=cost.get('after_formal_publication_id',0):
        from app.services.approved_draft_presentation import approved_drafts
        drafts = approved_drafts(db, project_id, documents=True)
        if not drafts:
            raise HTTPException(404, 'Admin has not approved a layout for this project yet.')
        from app.services.client_decision_service import plan_can_decide, plan_decision
        if cost:
            from app.services.project_budget import comparison
            cost={**cost,'estimate':{**cost['estimate'],'budget_comparison':comparison(db,project_id,cost['estimate'].get('totals',{}),incomplete=cost['estimate'].get('incomplete',False))}}
        return {'project': {'id': project.id, 'name': project.name, 'location': project.location, 'client_name': project.client_name},
            'approved_at': cost['published_at'] if cost else max(x['approved_at'] for x in drafts), 'layouts': drafts, 'estimate': cost['estimate'] if cost else None,
            # What a decision refers to, and the Client's decision once made (T4.1).
            'publication_id': cost['publication_id'] if cost else None,
            'decision': plan_decision(db, cost), 'can_decide': plan_can_decide(db, cost)}
    layouts = db.scalars(select(LayoutVersion).where(LayoutVersion.id.in_(publication.layout_version_ids),
                                                    LayoutVersion.project_id == project_id)).all()
    from app.services.canonical_extension_storage import retrieve_canonical_extension
    from app.models import ProjectFloor
    floor_names={floor.id:floor.name for floor in db.scalars(select(ProjectFloor).where(ProjectFloor.project_id==project_id)).all()}
    extensions={x.id:retrieve_canonical_extension(x.id) for x in layouts}
    estimate = db.get(Estimate, publication.estimate_id)
    if estimate is None or estimate.project_id != project_id:
        raise HTTPException(404, 'Published estimate is unavailable.')
    items = db.scalars(select(EstimateItem).where(EstimateItem.estimate_id == estimate.id).order_by(EstimateItem.line_number)).all()
    # Only the approved canonical document and captured estimate leave this boundary.
    return {'project': {'id': project.id, 'name': project.name, 'location': project.location, 'client_name': project.client_name},
            'approved_at': publication.approved_at,
            'layouts': [{'id': x.id, 'floor_id': x.project_floor_id, 'version': x.version_number,
                         'floor_name':floor_names.get(x.project_floor_id),
                         'geometry': x.geometry_document,
                         'extension': extensions[x.id].to_dict() if extensions[x.id] else None} for x in layouts],
            'estimate': {'id': estimate.id, 'version': estimate.version_number, 'total': estimate.total,
                         'currency': estimate.currency,'budget_comparison':comparison(db,project_id,{estimate.currency:estimate.total}), 'items': [{'name': x.material_name, 'quantity': x.quantity,
                            'unit': x.unit, 'unit_price': x.captured_unit_price, 'cost': x.line_total} for x in items]}}
