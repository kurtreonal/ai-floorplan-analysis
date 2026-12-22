"""T5.1 (panel item S5, owner answer Q9): messages between a project's Client, Admin and Designer.

Runs over HTTP inside the rolled-back verification transaction of ``test_role_flow_http``.
"""
from uuid import uuid4

import pytest
from sqlalchemy import event, func, select

from app.core.database import get_engine
from app.models import Project, User
from app.models.account_security import AdminActivity
from app.models.client_decision import ClientDecision
from app.models.process_terms import ProcessTerms
from app.models.project_message import ProjectMessage, ProjectMessageRead
from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)

UNREAD = '/api/notifications/messages'


@pytest.fixture(scope='module', autouse=True)
def message_tables():
    for model in (ClientDecision, ProcessTerms, ProjectMessage, ProjectMessageRead):
        model.__table__.create(get_engine(), checkfirst=True)


@pytest.fixture
def people(flow):  # noqa: F811
    """Admin, two Clients and two Designers, and one new request that has no Designer yet."""
    marker, everyone, ids = flow['marker'], {'admin': flow['browser']()}, {}
    sign_in(everyone['admin'], flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    for name, role in (('client', 'CLIENT'), ('stranger', 'CLIENT'), ('designer', 'DESIGNER'), ('standby', 'DESIGNER')):
        body = {**account(role, f'{name}-{marker}'), 'first_name': name.title()}
        ids[name] = ok(everyone['admin'].post('/api/admin/accounts', json=body), 201)['id']
        everyone[name] = flow['browser']()
        sign_in(everyone[name], body['username'], PASSWORDS[role], role)
    project_id = ok(everyone['client'].post('/api/client/projects', json=dict(
        name=f'Messages {marker}', location='Quezon City', contact_number='0917 555 0101', blueprint_availability='later',
        allocated_budget='90000', service_category='renovation', service_scopes=['electrical'], request_id=str(uuid4()))), 201)['id']

    def assign(name):
        ok(everyone['admin'].put(f'/api/projects/{project_id}/assignment', json={
            'client_id': ids['client'], 'designer_id': ids[name], 'allocated_budget': '90000', 'blueprint_availability': 'later'}))
    return {**everyone, 'db': flow['db'], 'ids': ids, 'project_id': project_id, 'url': f'/api/projects/{project_id}/messages', 'assign': assign}


def send(http, url, body, request_id=None):
    return http.post(url, json={'body': body, 'request_id': request_id or str(uuid4())})


def unread(http):
    data = ok(http.get(UNREAD))
    assert data['total'] == sum(project['unread'] for project in data['projects'])
    return data['total']


def test_only_the_client_admin_and_assigned_designer_take_part(people):
    url, admin, client = people['url'], people['admin'], people['client']
    # The Client can write before a Designer is assigned or anything is published.
    first = ok(send(client, url, '  Hello VED.  '), 201)
    assert (first['body'], first['mine'], first['sender_role'], first['sender_name']) == ('Hello VED.', True, 'CLIENT', 'Client Client')
    seen = ok(admin.get(url))
    assert [(m['body'], m['mine']) for m in seen['items']] == [('Hello VED.', False)]
    assert seen['participants'] == {'client': 'Client Client', 'designer': None} and seen['writable'] is True
    assert '@example.test' not in str(seen)

    people['assign']('designer')
    ok(send(people['designer'], url, 'I am your Designer.'), 201)
    assert ok(client.get(url))['participants']['designer'] == 'Designer Designer'

    def outside(*names):
        for name in names:
            http = people[name]
            assert http.get(url).status_code == send(http, url, 'Let me in.').status_code == 404
            assert http.post(f'{UNREAD}/read', json={'project_id': people['project_id'], 'through_id': 9**9}).status_code == 404
            assert unread(http) == 0

    outside('stranger', 'standby')
    # A reassignment moves access at once; the new Designer can read what came before.
    people['assign']('standby')
    outside('designer', 'stranger')
    assert [m['body'] for m in ok(people['standby'].get(url))['items']] == ['Hello VED.', 'I am your Designer.']
    assert unread(people['standby']) == 2

    # Nobody reads or writes in an archived project, and it leaves every count.
    people['db'].get(Project, people['project_id']).status = 'archived'
    people['db'].flush()
    outside('admin', 'client', 'standby')
    assert admin.get('/api/projects/999999999/messages').status_code == 404


def test_signed_out_and_cross_site_requests_are_refused(people, flow):  # noqa: F811
    url = people['url']
    visitor = flow['browser']()
    assert visitor.get(url).status_code == send(visitor, url, 'Hi').status_code == visitor.get(UNREAD).status_code == 401
    other = {'Origin': 'https://elsewhere.example'}
    body = {'body': 'Hi', 'request_id': str(uuid4())}
    assert people['client'].post(url, json=body, headers=other).status_code == 403
    assert people['client'].post(f'{UNREAD}/read', json={'project_id': people['project_id'], 'through_id': 1}, headers=other).status_code == 403


def test_text_is_checked_sender_comes_from_the_session_and_a_double_click_posts_once(people):
    url, client, db = people['url'], people['client'], people['db']
    for body in ('', '   \n ', 'x' * 2001):
        assert send(client, url, body).status_code == 422
    forged = {'body': 'Hi', 'request_id': str(uuid4()), 'sender_user_id': people['ids']['designer']}
    assert client.post(url, json=forged).status_code == 422
    markup = '<b>Bold</b> & "quotes" ₱ 👍\nSecond line'
    key = str(uuid4())
    sent = ok(send(client, url, markup, key), 201)
    assert sent['body'] == markup and ok(send(client, url, markup, key), 201)['id'] == sent['id']
    assert send(client, url, 'Other text', key).status_code == 409
    # The same id from another person is another message.
    assert ok(send(people['admin'], url, markup, key), 201)['id'] != sent['id']
    assert db.scalar(select(func.count()).select_from(ProjectMessage).where(ProjectMessage.project_id == people['project_id'])) == 2
    # Messages stay as sent, and the activity log never holds their text.
    assert client.delete(f"{url}/{sent['id']}").status_code in (404, 405)
    logged = db.scalars(select(AdminActivity.summary).where(AdminActivity.action == 'PROJECT_MESSAGE_SENT')).all()
    assert logged == ['Sent a project message.'] * 2


def test_unread_counts_belong_to_each_reader(people, flow):  # noqa: F811
    url, admin, client, designer = (people[key] for key in ('url', 'admin', 'client', 'designer'))
    people['assign']('designer')
    ids = [ok(send(client, url, text), 201)['id'] for text in ('One', 'Two')]
    assert (unread(client), unread(admin), unread(designer)) == (0, 2, 2)  # own messages never count
    [entry] = ok(admin.get(UNREAD))['projects']
    assert (entry['project_id'], entry['unread'], entry['latest']['body']) == (people['project_id'], 2, 'Two')

    def read(http, through):
        return ok(http.post(f'{UNREAD}/read', json={'project_id': people['project_id'], 'through_id': through}))['total']
    ok(admin.get(url))
    assert unread(admin) == 2  # loading alone does not mark anything read
    assert read(admin, ids[0]) == 1
    assert read(admin, ids[1]) == 0 and read(admin, ids[0]) == 0  # never moves back
    assert unread(designer) == 2
    # A mark can't reach past the newest message, so later ones still count.
    assert read(designer, 9**9) == 0
    ok(send(client, url, 'Three'), 201)
    assert (unread(admin), unread(designer)) == (1, 1)

    # Every Admin has their own count.
    db, marker = people['db'], uuid4().hex[:10]
    second = User(oauth_provider='local', oauth_subject=f'admin-{marker}', display_name=None,
                  role=db.scalar(select(User).where(User.email == f"{flow['admin_username']}@example.test")).role)
    db.add(second); db.flush()
    from app.services import project_message_service as service
    assert service.unread(db, second)['total'] == 3
    # A missing display name falls back to the role, never to an email.
    assert service._name(second) == 'VED Admin'


def test_history_loads_in_pages_and_unread_uses_one_query_for_all_projects(people, flow):  # noqa: F811
    url, admin, client, db = people['url'], people['admin'], people['client'], people['db']
    client_id = people['ids']['client']
    db.add_all(ProjectMessage(project_id=people['project_id'], sender_user_id=client_id, request_id=str(uuid4()), body=f'm{i}') for i in range(65))
    db.flush()
    page, seen = ok(admin.get(url)), []
    while True:
        assert len(page['items']) <= 30
        seen = [m['body'] for m in page['items']] + seen
        if page['next_before'] is None:
            break
        page = ok(admin.get(url, params={'before': page['next_before']}))
    assert seen == [f'm{i}' for i in range(65)]

    from app.services import project_message_service as service
    user = db.scalar(select(User).where(User.email == f"{flow['admin_username']}@example.test"))

    def queries():
        count = []
        listener = lambda *args: count.append(1)  # noqa: E731
        event.listen(db.get_bind(), 'before_cursor_execute', listener)
        try:
            total = service.unread(db, user)['total']
        finally:
            event.remove(db.get_bind(), 'before_cursor_execute', listener)
        return len(count), total
    queries()
    one, total = queries()
    for number in range(3):
        project = Project(owner_id=user.id, name=f'Other {number}', status='draft')
        db.add(project); db.flush()
        db.add(ProjectMessage(project_id=project.id, sender_user_id=client_id, request_id=str(uuid4()), body='Hi'))
    db.flush()
    assert queries() == (one, total + 3)


def test_a_project_without_a_client_account_still_has_messages(people, flow):  # noqa: F811
    admin, designer, db = people['admin'], people['designer'], people['db']
    project = Project(owner_id=people['ids']['designer'], name='No Client account', status='draft')
    db.add(project); db.flush()
    url = f'/api/projects/{project.id}/messages'
    ok(send(admin, url, 'Please start.'), 201)
    assert ok(designer.get(url))['participants'] == {'client': None, 'designer': 'Designer Designer'}
    assert unread(designer) == 1 and people['client'].get(url).status_code == 404
