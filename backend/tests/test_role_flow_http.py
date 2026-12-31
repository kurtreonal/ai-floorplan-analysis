"""Panel audit A-10: the Client -> Admin -> Designer -> Admin -> Client flow, over HTTP.

Every role signs in with a username and password through ``/api/auth/password-login``
and keeps its own session cookie, so authentication, role checks and project access run
exactly as they do in the app. No ``get_current_user`` override is used.

The whole flow runs inside one rolled-back transaction on the isolated
``ved_electrical_verify`` database. All records are synthetic. Passwords are random per
run, so no password-like literal is committed.
"""
from datetime import date, datetime, timedelta
from decimal import Decimal
import re
from secrets import token_urlsafe
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db, get_engine
from app.main import create_app
from app.models import Role, User
from app.models.account_security import AdminActivity
from app.models.client_workflow import DraftBomPublication, LocalCredential
from app.models.client_decision import ClientDecision
from app.models.site_visit import SiteVisit
from app.services import local_accounts
from app.services.approved_draft_presentation import SIZE_FIELDS
from app.services.local_accounts import hash_password
from tests.managed_accounts import client_role

ORIGIN = 'http://localhost:5173'


@pytest.fixture(scope='module', autouse=True)
def site_visit_table():
    # The publication gate (T3.2b) reads site_visits; create the additive table on its own
    # connection before any test transaction opens (MySQL DDL commits implicitly).
    # Step 12 records a Client decision (T4.1).
    for model in (SiteVisit, ClientDecision):
        model.__table__.create(get_engine(), checkfirst=True)


PASSWORDS = {role: token_urlsafe(12) for role in ('ADMIN', 'DESIGNER', 'CLIENT')}
PROFILE = dict(phone_number='0917 555 0101', location='Quezon City')


def ok(response, status=200):
    assert response.status_code == status, f'{response.request.method} {response.request.url.path}: {response.status_code} {response.text}'
    return response.json()


@pytest.fixture
def flow():
    """An app on the verification database plus a seeded Admin who signs in by password."""
    base = get_settings()
    assert base.database_url and 'ved_electrical_verify' in base.database_url
    settings = Settings(_env_file=None, app_env='development', database_url=base.database_url,
        session_secret='role-flow-test-session-secret-0123456789abcdef', cors_allowed_origins=ORIGIN,
        auto_start_demo_worker=False, auto_start_interpretation_worker=False)
    engine = get_engine()
    assert engine.url.database == 'ved_electrical_verify'
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            with Session(connection, join_transaction_mode='create_savepoint', expire_on_commit=False) as db:
                client_role(db)  # the verification schema seeds only ADMIN and DESIGNER
                marker = uuid4().hex[:10]
                admin = User(oauth_provider='local', oauth_subject=f'admin-{marker}', email=f'admin-{marker}@example.test',
                             display_name='Flow Admin', role=db.scalar(select(Role).where(Role.name == 'ADMIN')))
                db.add(admin); db.flush()
                db.add(LocalCredential(user_id=admin.id, username=f'admin-{marker}', password_hash=hash_password(PASSWORDS['ADMIN'])))
                db.flush()
                app = create_app(settings)
                app.dependency_overrides[get_db] = lambda: (yield db)
                local_accounts._attempts.clear()
                clients = []

                def browser():
                    http = TestClient(app, headers={'Origin': ORIGIN})
                    clients.append(http)
                    return http

                yield dict(db=db, browser=browser, marker=marker, admin_username=f'admin-{marker}')
                for http in clients:
                    http.close()
        finally:
            transaction.rollback()


def sign_in(http, username, password, role):
    me = ok(http.post('/api/auth/password-login', json={'username': username, 'password': password}))
    assert ok(http.get('/api/auth/me'))['role'] == me['role'] == role
    return me


def account(role, marker):
    return dict(username=f'{role.lower()}-{marker}', password=PASSWORDS[role], confirm_password=PASSWORDS[role],
                first_name='Flow', last_name=role.title(), email=f'{role.lower()}-{marker}@example.test',
                role=role, **PROFILE)


def test_client_admin_designer_role_flow_over_http(flow):
    marker = flow['marker']
    admin, designer, client = flow['browser'](), flow['browser'](), flow['browser']()

    # 1. Admin signs in and creates a Designer and a Client account.
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    designer_id = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker)), 201)['id']
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    listed = {row['id'] for row in ok(admin.get('/api/admin/accounts'))}
    assert {designer_id, client_id} <= listed
    legend = ok(admin.post('/api/admin/symbol-legends', json={
        'class_id': 7001, 'name': f'Duplex convenience outlet {marker}', 'is_active': True}), 201)

    # 2. Both new accounts sign in with the password the Admin set.
    sign_in(designer, f'designer-{marker}', PASSWORDS['DESIGNER'], 'DESIGNER')
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')

    # 3. The Client sees the Designer among preferred Designers and sends a request.
    assert designer_id in {row['id'] for row in ok(client.get('/api/client/designers'))}
    request = dict(name=f'Flow request {marker}', location='Quezon City', contact_number='0917 555 0101',
                   blueprint_availability='unavailable', allocated_budget='150000',
                   service_category='renovation', service_scopes=['electrical'],
                   preferred_designer_id=designer_id, request_id=str(uuid4()))
    past = dict(request, request_id=str(uuid4()), preferred_start_date=str(date.today() - timedelta(days=1)))
    assert client.post('/api/client/projects', json=past).status_code == 422
    retired = dict(request, request_id=str(uuid4()), service_types=['new_construction', 'renovation'])
    assert client.post('/api/client/projects', json=retired).status_code == 422
    submitted = ok(client.post('/api/client/projects', json=request), 201)
    project_id = submitted['id']
    assert submitted['intake_status'] == 'pending_admin'
    assert ok(client.post('/api/client/projects', json=request), 201)['id'] == project_id  # same request, same project
    assert project_id in {row['id'] for row in ok(client.get('/api/client/projects'))}

    # 4. The Client cannot open Designer or Admin APIs.
    assert client.get(f'/api/projects/{project_id}').status_code == 403
    assert client.get(f'/api/projects/{project_id}/approved-bom').status_code == 403
    assert client.get('/api/admin/draft-submissions').status_code == 403

    # 5. Client -> Admin message, Admin reply, Client reads the reply.
    sent = ok(client.post('/api/contact', json={'subject': 'Site question', 'message': 'Can the survey happen next week?'}), 201)
    assert sent['id'] in {row['id'] for row in ok(admin.get('/api/contact'))['items']}
    ok(admin.post(f"/api/contact/{sent['id']}/reply", json={'message': 'Yes, we will confirm a date by email.'}))
    thread = ok(client.get(f"/api/contact/{sent['id']}"))
    assert 'Yes, we will confirm a date by email.' in str(thread)

    # 6. Admin sees the request as Submitted, then assigns the Client and Designer.
    assert ok(admin.get(f'/api/projects/{project_id}/workflow'))['stage'] == 'submitted'
    assert designer.get(f'/api/projects/{project_id}').status_code == 404  # not assigned yet
    ok(admin.put(f'/api/projects/{project_id}/assignment', json={
        'client_id': client_id, 'designer_id': designer_id, 'blueprint_availability': 'unavailable'}))
    assert ok(admin.get(f'/api/projects/{project_id}/workflow'))['stage'] == 'for_design'
    # The first assignment replaces no Designer, so nobody gets a "your assignments changed"
    # notice; the Admin who owned the intake must not see Designer-directed text (A-15).
    notices = lambda: [row['target_id'] for row in ok(admin.get('/api/admin/activity')) if row['action'] == 'DESIGNER_ASSIGNMENT_CHANGED']
    assert notices() == []
    # A real reassignment still tells the replaced Designer, and only them.
    standby_id = ok(admin.post('/api/admin/accounts', json=account('DESIGNER', marker + 'b')), 201)['id']
    assignment = {'client_id': client_id, 'blueprint_availability': 'unavailable'}
    ok(admin.put(f'/api/projects/{project_id}/assignment', json=dict(assignment, designer_id=standby_id)))
    ok(admin.put(f'/api/projects/{project_id}/assignment', json=dict(assignment, designer_id=designer_id)))
    assert sorted(notices()) == sorted([designer_id, standby_id])

    # 7. The Designer makes a blank 10 m x 8 m Power plan (no detector).
    floor_id = ok(designer.post(f'/api/projects/{project_id}/floors', json={'name': 'Ground floor'}), 201)['id']
    blank = dict(project_floor_id=floor_id, request_id=str(uuid4()), width_meters=10, length_meters=8, layout_types=['power'])
    assert client.post(f'/api/projects/{project_id}/manual-floor-plans', json=blank).status_code == 403
    assert designer.post(f'/api/projects/{project_id}/manual-floor-plans',
                         json=dict(blank, request_id=str(uuid4()), layout_types=['data'])).status_code == 422
    plan = ok(designer.post(f'/api/projects/{project_id}/manual-floor-plans', json=blank), 201)
    assert ok(designer.post(f'/api/projects/{project_id}/manual-floor-plans', json=blank), 201)['id'] == plan['id']
    plan_id = plan['id']

    # 8. The Designer places two outlets, draws one wire and saves the draft.
    workspace = ok(designer.get(f'/api/floor-plans/{plan_id}/interpretation'))
    run_id = workspace['candidate_run_id']
    assert workspace['review'] is None
    outlets = [dict(id=f'manual-symbol-{n:04d}', disposition='added', center=dict(x=x, y=640.0),
                    symbol_legend_id=legend['id'], custom_unit_price=250) for n, x in ((1, 400.0), (2, 1200.0))]
    wire = dict(id='manual-wiring-0001', disposition='added', points=[dict(x=400.0, y=640.0), dict(x=1200.0, y=640.0)],
                completeness='complete', elevation_meters=None, height_above_floor_meters=2.6, path_origin='manual',
                device_attachments=[dict(symbol_id='manual-symbol-0001', point_index=0),
                                    dict(symbol_id='manual-symbol-0002', point_index=1)])
    # The look of a floor (V5) is kept, sent and published with the plan; it is never on a list or priced.
    hall = dict(id='manual-room-0001', disposition='added', name='Hall', floor_finish='carpet',
                boundary=[dict(x=x, y=y) for x, y in ((300.0, 500.0), (1300.0, 500.0), (1300.0, 800.0), (300.0, 800.0))])
    # So is furniture.
    bed = dict(id='furniture-0001', kind='bed_double', center=dict(x=500.0, y=650.0), turn_degrees=90, size_meters=[1.8, 2.05, 1.05], source='manual')
    review = dict(candidate_run_id=run_id, expected_revision_number=None, review_complete=False,
                  approved_for_layout=False, wall_thickness_meters=None, wall_height_meters=None,
                  evidence_notes='Designer-drawn blank plan for the role-flow test.', walls=[], rooms=[hall],
                  symbols=outlets, observed_wiring=[wire], furniture=[bed])
    saved = ok(designer.post(f'/api/floor-plans/{plan_id}/interpretation/reviews', json=review), 201)
    revision = saved['review']['revision_number']
    assert revision == 1 and len(saved['review']['symbols']) == 2
    for reader in (client, admin):  # they only look at a plan
        assert reader.post(f'/api/floor-plans/{plan_id}/interpretation/reviews', json={**review, 'expected_revision_number': revision, 'furniture': []}).status_code == 403

    # The Designer's planning BOM names its source plan, not its database id (A-14).
    sources = ok(designer.get(f'/api/projects/{project_id}/bom'))['planning']['sources']
    assert [source['floor_plan_name'] for source in sources if source['floor_plan_id'] == plan_id] == ['Ground floor \u2013 Power layout']

    # 9. The Designer submits the draft; the project moves to For review.
    submission = f'/api/projects/{project_id}/floor-plans/{plan_id}/submission'
    assert designer.post(submission, json={'candidate_run_id': run_id, 'revision_number': revision + 1}).status_code == 409
    assert designer.post(submission, json={'candidate_run_id': run_id, 'revision_number': revision, 'note': 'x' * 501}).status_code == 422
    sent = ok(designer.post(submission, json={'candidate_run_id': run_id, 'revision_number': revision, 'note': '  The panel is by the door.  '}))
    assert (sent['status'], sent['note'], sent['decided_by_name'], sent['decided_at']) == ('submitted', 'The panel is by the door.', None, None)
    assert ok(admin.get(f'/api/projects/{project_id}/workflow'))['stage'] == 'for_review'
    # The Admin reads the note, returns the plan, and the Designer sees who did and when.
    [waiting] = [row for row in ok(admin.get('/api/admin/draft-submissions')) if row['project_id'] == project_id]
    assert waiting['note'] == 'The panel is by the door.' and waiting['message'].startswith('Submitted planning draft')
    ok(admin.post(f"/api/admin/draft-submissions/{waiting['review_id']}", json={'approve': False, 'note': 'Move the panel.'}))
    back = ok(designer.get(submission))
    assert (back['status'], back['message'], back['decided_by_name']) == ('returned', 'Move the panel.', 'Flow Admin') and back['decided_at']
    # Sent again with a blank note: the earlier note belongs to the earlier submission.
    again = ok(designer.post(submission, json={'candidate_run_id': run_id, 'revision_number': revision, 'note': '   '}))
    assert (again['status'], again['note'], again['decided_by_name']) == ('submitted', None, None)
    assert ok(admin.get(f'/api/projects/{project_id}/workflow'))['stage'] == 'for_review'
    assert client.get(f'/api/client/projects/{project_id}/publication').status_code == 404  # a draft is never shown

    # 10. Admin finds the submission, previews its BOM and approves it.
    pending = [row for row in ok(admin.get('/api/admin/draft-submissions')) if row['project_id'] == project_id]
    assert len(pending) == 1 and pending[0]['status'] == 'submitted' and pending[0]['note'] is None
    # Staff see the plan's name, never its database id (panel audit A-13).
    plan_label = 'Ground floor \u2013 Power layout'
    assert pending[0]['floor_plan_name'] == plan_label
    saved = [row['summary'] for row in ok(admin.get('/api/admin/activity')) if row['action'] == 'DRAFT_SAVED']
    assert saved and all(plan_label in text and f'plan {plan_id}' not in text for text in saved)
    review_id = pending[0]['review_id']
    assert (pending[0]['client_name'], pending[0]['designer_name']) == ('Flow Client', 'Flow Designer')
    assert designer.get(f'/api/admin/draft-submissions/{review_id}/bom').status_code == 403
    preview = ok(admin.get(f'/api/admin/draft-submissions/{review_id}/bom'))
    # The Reviews page draws exactly the sent revision, with no internal evidence.
    assert designer.get(f'/api/admin/draft-submissions/{review_id}/plan').status_code == 403
    sent_plan = ok(admin.get(f'/api/admin/draft-submissions/{review_id}/plan'))
    assert set(sent_plan) == {'project', 'layouts', 'scores', 'legend_artwork'} and sent_plan['scores'] == {}
    assert sent_plan['project'] == {'id': project_id, 'name': request['name']}
    # It is drawn as large as the Designer sees it, and with no more of the measuring than that.
    context = ok(designer.get(f'/api/floor-plans/{plan_id}/interpretation'))['routing_context']
    sizes = sent_plan['layouts'][0]['sizes']
    assert set(sizes) == set(SIZE_FIELDS) and sizes == {key: context.get(key) for key in SIZE_FIELDS} and sizes['pixels_per_meter'] > 0
    assert designer.post(f'/api/admin/draft-submissions/{review_id}', json={'approve': True, 'note': 'Fine.'}).status_code == 403
    assert admin.post(f'/api/admin/draft-submissions/{review_id}', json={'approve': True, 'note': '   '}).status_code == 422
    # T3.2b: the site-visit gate is on by default, so nothing reaches the Client before a
    # completed visit.
    assert ok(admin.get('/api/application-defaults'))['settings']['require_site_visit_before_publication'] is True
    for gated in (admin.post(f'/api/admin/draft-submissions/{review_id}', json={'approve': True, 'note': 'Approved for the Client.'}),
                  admin.post(f'/api/projects/{project_id}/approved-bom')):
        assert gated.status_code == 409 and 'completed site visit' in gated.text
    assert [row['status'] for row in ok(admin.get('/api/admin/draft-submissions')) if row['review_id'] == review_id] == ['submitted']
    soon = (datetime.now() + timedelta(days=1)).replace(microsecond=0)
    visit = ok(designer.post(f'/api/projects/{project_id}/site-visits', json={
        'scheduled_start': soon.isoformat(), 'scheduled_end': (soon + timedelta(hours=1)).isoformat()}), 201)
    stored = flow['db'].get(SiteVisit, visit['id'])  # the visit has now taken place
    stored.scheduled_start, stored.scheduled_end = datetime.now() - timedelta(hours=2), datetime.now() - timedelta(hours=1)
    flow['db'].flush()
    ok(designer.patch(f"/api/projects/{project_id}/site-visits/{visit['id']}", json={'status': 'completed'}))
    ok(admin.post(f'/api/admin/draft-submissions/{review_id}', json={'approve': True, 'note': 'Approved for the Client.'}))
    assert ok(admin.get(f'/api/projects/{project_id}/workflow'))['stage'] == 'for_approval'
    approved = [item for item in ok(designer.get('/api/notifications'))['items'] if item['title'] == 'Proposal approved']
    assert approved and approved[0]['context'] == f"{request['name']} \u00b7 {plan_label} \u00b7 Revision {revision}"

    # 11. Admin publishes the approved BOM; staff read the same document the Client sees.
    assert designer.post(f'/api/projects/{project_id}/approved-bom').status_code == 403
    published = ok(admin.post(f'/api/projects/{project_id}/approved-bom'))
    estimate = published['estimate']
    assert published['published_at'] and estimate['kind'] == 'approved_bom'
    assert estimate['total'] == preview['total'] and estimate['incomplete'] == preview['incomplete']
    for staff in (admin, designer):
        assert ok(staff.get(f'/api/projects/{project_id}/approved-bom')) == {**published, 'decision': None}  # not decided yet

    # 12. The Client opens the publication: the approved layout and the same BOM.
    assert designer.get(f'/api/client/projects/{project_id}/publication').status_code == 403
    view = ok(client.get(f'/api/client/projects/{project_id}/publication'))
    assert view['project']['id'] == project_id
    assert view['layouts'][0]['sizes'] == sizes
    # The Designer raises the ceiling after the approval: the workspace follows, the approved plan does not.
    measuring = f'/api/projects/{project_id}/floor-plans/{plan_id}/measurement-settings'
    job = ok(designer.get(f'/api/floor-plans/{plan_id}/interpretation'))['processing_job_id']
    now = ok(designer.get(measuring, params={'processing_job_id': job}))
    ok(designer.put(measuring, json={**now['settings'], 'height_mode': 'custom', 'floor_to_ceiling_height_meters': 4.5,
                                     'expected_revision': now['revision'], 'request_id': str(uuid4()), 'processing_job_id': job}))
    assert ok(designer.get(f'/api/floor-plans/{plan_id}/interpretation'))['routing_context']['ceiling_height_meters'] == 4.5
    for reader, path in ((client, f'/api/client/projects/{project_id}/publication'), (admin, f'/api/admin/draft-submissions/{review_id}/plan')):
        assert ok(reader.get(path))['layouts'][0]['sizes'] == sizes
    assert sizes['ceiling_height_meters'] != 4.5
    # A plan that was approved before sizes were captured keeps reading today's.
    stored_bom = flow['db'].scalar(select(DraftBomPublication).where(DraftBomPublication.project_id == project_id).order_by(DraftBomPublication.id.desc()).limit(1))
    captured_document = stored_bom.document
    stored_bom.document = {**captured_document, 'plans': [{k: v for k, v in plan.items() if k != 'sizes'} for plan in captured_document['plans']]}
    flow['db'].flush()
    assert ok(client.get(f'/api/client/projects/{project_id}/publication'))['layouts'][0]['sizes']['ceiling_height_meters'] == 4.5
    stored_bom.document = captured_document
    flow['db'].flush()
    assert sent_plan['layouts'][0]['draft']['rooms'] == view['layouts'][0]['draft']['rooms'] == [hall]
    shown_bed = {key: value for key, value in bed.items() if key != 'source'}
    assert sent_plan['layouts'][0]['draft']['furniture'] == view['layouts'][0]['draft']['furniture'] == [shown_bed]
    assert not any(word in str(view['estimate']) for word in ('carpet', 'bed_double', 'furniture'))
    # The Client's copy adds only the comparison with the allocated budget.
    comparison = view['estimate'].pop('budget_comparison')
    # The Client approves this version once; the Admin sees it and the stage moves (T4.1).
    assert view['decision'] is None and view['can_decide'] is True
    listed = lambda: next(row for row in ok(client.get('/api/client/projects')) if row['id'] == project_id)
    assert listed()['plan_can_decide'] is True
    decision = dict(subject_type='publication', subject_id=view['publication_id'], decision='approved')
    ok(client.post(f'/api/projects/{project_id}/client-decisions', json=decision), 201)
    assert client.post(f'/api/projects/{project_id}/client-decisions', json=decision).status_code == 409
    decided = ok(client.get(f'/api/client/projects/{project_id}/publication'))
    assert decided['decision']['decision'] == 'approved' and decided['can_decide'] is False
    assert listed()['plan_can_decide'] is False
    assert [row['outdated'] for row in ok(admin.get(f'/api/projects/{project_id}/client-decisions'))] == [False]
    assert ok(admin.get(f'/api/projects/{project_id}/workflow'))['stage'] == 'client_approved'
    # The Client's own history, newest first. Returning the plan to the Designer is not in it.
    history = ok(client.get(f'/api/client/projects/{project_id}/timeline'))
    assert [event['kind'] for event in history if event['kind'] != 'visit_completed'] == [
        'plan_decided', 'plan_sent', 'design_started', 'request_sent']
    assert (history[0]['mine'], history[0]['decision'], history[0]['amount']) == (True, 'approved', None)
    assert [event['at'] for event in history if event['kind'] == 'visit_completed'] == [stored.scheduled_start.isoformat()]
    assert 'Move the panel.' not in str(history) and 'by the door' not in str(history)
    assert view['estimate'] == estimate
    assert preview['items'] == estimate['items']  # what the Admin read before approving
    assert comparison['allocated_budget'] == '150000.00' and comparison['estimated_total'] == estimate['total']
    # Two hand-placed outlets at the Designer's price; the drawn wire is measured but not
    # yet priced, so the total is a priced subtotal flagged incomplete (decision D2).
    assert estimate['total'] == '500.00' and estimate['incomplete'] is True
    outlet = next(row for row in estimate['items'] if row['name'] == legend['name'])
    assert (outlet['quantity'], outlet['unit_price'], outlet['cost']) == ('2', '250.00', '500.00')
    wiring = [row for row in estimate['items'] if row['unit'] == 'meter']
    assert wiring and all(Decimal(row['quantity']) >= 5 and row['cost'] is None for row in wiring)  # 5 m run plus drops
    # Path rows name the missing product, never an internal path id, and show metres to
    # two decimals (panel audit A-14). Wire and conduit stay separate purchases.
    assert sorted(row['name'] for row in wiring) == ['Conduit \u2014 product not chosen', 'Wire/cable \u2014 product not chosen']
    assert all(re.fullmatch(r'\d+\.\d{2}', row['quantity']) for row in wiring)
    [layout] = view['layouts']
    assert layout['kind'] == 'approved_draft' and layout['floor_id'] == floor_id
    [reviewed] = sent_plan['layouts']
    assert reviewed['kind'] == 'sent_draft' and all(reviewed[key] == layout[key] for key in ('id', 'floor_name', 'version', 'width', 'height', 'draft'))
    assert [s['id'] for s in layout['draft']['symbols']] == ['manual-symbol-0001', 'manual-symbol-0002']
    assert [w['id'] for w in layout['draft']['observed_wiring']] == ['manual-wiring-0001']


def test_a_blocked_person_stays_listed_and_can_be_let_in_again(flow):
    marker = flow['marker']
    admin, client = flow['browser'](), flow['browser']()
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')

    def listed():
        return next((row for row in ok(admin.get('/api/admin/accounts')) if row['id'] == client_id), None)

    def save(disabled):
        kept = {key: value for key, value in account('CLIENT', marker).items() if 'password' not in key}
        ok(admin.put(f'/api/admin/accounts/{client_id}', json={**kept, 'expected_revision': listed()['revision'], 'disabled': disabled}))
    save(True)
    assert listed()['disabled'] is True
    assert client.get('/api/auth/me').status_code == 401
    refused = flow['browser']().post('/api/auth/password-login', json={'username': f'client-{marker}', 'password': PASSWORDS['CLIENT']})
    assert refused.status_code == 401
    save(False)
    assert listed()['disabled'] is False
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')  # The same password still works.
    # A removed person leaves the list for good.
    ok(admin.request('DELETE', f'/api/admin/accounts/{client_id}', json={'expected_revision': listed()['revision']}))
    assert listed() is None


def test_a_password_set_by_the_admin_shows_its_date_and_who_set_it(flow):
    marker = flow['marker']
    admin, client = flow['browser'](), flow['browser']()
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    client_id = ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)['id']
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')
    assert ok(client.get('/api/auth/methods'))['password_changed_at'] is None

    def save(**changes):
        [row] = [x for x in ok(admin.get('/api/admin/accounts')) if x['id'] == client_id]
        kept = {key: value for key, value in account('CLIENT', marker).items() if 'password' not in key}
        ok(admin.put(f'/api/admin/accounts/{client_id}', json={**kept, 'expected_revision': row['revision'], **changes}))
    save(location='Makati City')  # an edit without a new password records nothing
    changed = token_urlsafe(12)
    save(password=changed, confirm_password=changed)
    sign_in(client, f'client-{marker}', changed, 'CLIENT')
    assert ok(client.get('/api/auth/methods'))['password_changed_at']
    [entry] = flow['db'].scalars(select(AdminActivity).where(AdminActivity.target_type == 'user',
        AdminActivity.target_id == client_id, AdminActivity.action.like('PASSWORD%'))).all()
    assert (entry.action, entry.actor_id) == ('PASSWORD_SET_BY_ADMIN', ok(admin.get('/api/auth/me'))['id'])
    assert changed not in entry.summary
