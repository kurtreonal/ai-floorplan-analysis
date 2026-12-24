"""One list of every conversation: project messages and messages to VED, for each role.

Runs over HTTP inside the rolled-back verification transaction of ``test_role_flow_http``.
"""
from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import event

from app.core.database import get_engine
from app.models.contact_message import ContactMessage
from app.models.project_message import ProjectMessage
from app.services import contact_service, conversation_service
from tests.test_project_messages_http import UNREAD, message_tables, people, send  # noqa: F401  (fixtures)
from tests.test_role_flow_http import flow, ok  # noqa: F401  (flow is a fixture)

URL = '/api/conversations'


@pytest.fixture(autouse=True)
def fresh_message_limit():
    contact_service._attempts.clear()


def names(data):
    return [(item['kind'], item['title'], item['unread']) for item in data['items']]


def ask(http, subject, **extra):
    return ok(http.post('/api/contact', json={'subject': subject, 'message': f'{subject}: a short question.', **extra}), 201)['id']


def test_every_role_sees_only_their_own_conversations_in_one_list(people, flow):  # noqa: F811
    admin, client, designer, stranger = (people[name] for name in ('admin', 'client', 'designer', 'stranger'))
    assert ok(client.get(URL)) == {'items': [], 'unread': 0, 'next_before': None}
    people['assign']('designer')
    ok(send(client, people['url'], 'Hello\n  VED.'), 201)
    ok(send(client, people['url'], 'Is Monday fine?'), 201)
    question = ask(client, 'Opening hours')
    visitor = flow['browser']()
    ok(visitor.post('/api/contact/public', json={'name': 'Walk-in Visitor', 'email': 'visitor@example.test',
        'subject': 'New house', 'message': 'Do you work outside the city?'}), 201)
    notice = ask(admin, 'Holiday schedule', recipient_id=people['ids']['designer'])

    seen = ok(admin.get(URL))
    assert sorted(names(seen)) == sorted([('project', f"Messages {flow['marker']}", 2), ('contact', 'Opening hours', 1),
                                          ('contact', 'New house', 1), ('contact', 'Holiday schedule', 0)])
    assert seen['unread'] == 4 and seen['next_before'] is None
    by_title = {item['title']: item for item in seen['items']}
    project = by_title[f"Messages {flow['marker']}"]
    assert (project['id'], project['preview'], project['last_sender_name'], project['last_mine']) == (
        people['project_id'], 'Is Monday fine?', 'Client Client', False)
    assert (project['client_name'], project['designer_name'], project['with_name']) == ('Client Client', 'Designer Designer', None)
    assert (by_title['New house']['with_name'], by_title['New house']['with_role']) == ('Walk-in Visitor', 'VISITOR')
    assert (by_title['Opening hours']['with_name'], by_title['Opening hours']['with_role']) == ('Client Client', 'CLIENT')
    assert (by_title['Holiday schedule']['with_name'], by_title['Holiday schedule']['with_role'],
            by_title['Holiday schedule']['last_mine']) == ('Designer Designer', 'DESIGNER', True)

    # The Client's own question is listed before anyone answers it, and nothing of anyone else's is.
    assert sorted(names(ok(client.get(URL)))) == sorted([('project', f"Messages {flow['marker']}", 0), ('contact', 'Opening hours', 0)])
    assert sorted(names(ok(designer.get(URL)))) == sorted([('project', f"Messages {flow['marker']}", 2), ('contact', 'Holiday schedule', 1)])
    assert ok(designer.get(URL))['unread'] == 3
    assert ok(stranger.get(URL))['items'] == ok(people['standby'].get(URL))['items'] == []

    # A tab shows one kind; the unread total still covers both.
    assert names(ok(admin.get(URL, params={'kind': 'project'}))) == [('project', f"Messages {flow['marker']}", 2)]
    assert {item['kind'] for item in ok(admin.get(URL, params={'kind': 'contact'}))['items']} == {'contact'}
    assert ok(admin.get(URL, params={'kind': 'project'}))['unread'] == 4

    # Reading and answering through the two existing APIs shows up here.
    newest = ok(admin.get(people['url']))['items'][-1]['id']
    ok(admin.post(f'{UNREAD}/read', json={'project_id': people['project_id'], 'through_id': newest}))
    ok(admin.post(f'/api/contact/{question}/read', json={}))
    assert ok(admin.get(URL))['unread'] == 1
    ok(admin.post(f'/api/contact/{question}/reply', json={'message': 'From eight to five, every weekday.'}))
    answered = next(item for item in ok(client.get(URL))['items'] if item['kind'] == 'contact')
    assert (answered['id'], answered['unread'], answered['preview'], answered['last_mine'], answered['with_role']) == (
        question, 1, 'From eight to five, every weekday.', False, 'ADMIN')
    assert next(item for item in ok(designer.get(URL))['items'] if item['kind'] == 'contact')['id'] == notice

    # A reassignment moves the project conversation at once.
    people['assign']('standby')
    assert names(ok(designer.get(URL))) == [('contact', 'Holiday schedule', 1)]
    assert names(ok(people['standby'].get(URL))) == [('project', f"Messages {flow['marker']}", 2)]


def test_an_old_reply_saved_on_the_message_is_its_newest_line(people):
    client, db = people['client'], people['db']
    question = ask(client, 'Old question')
    row = db.get(ContactMessage, question)
    row.reply, row.replied_by, row.replied_at = 'Answered the old way.', None, datetime(2030, 1, 2, 3, 4, 5)
    db.flush()
    [item] = ok(client.get(URL))['items']
    assert (item['preview'], item['last_mine'], item['last_sender_name'], item['updated_at']) == (
        'Answered the old way.', False, 'VED Admin', '2030-01-02T03:04:05')


def test_pages_are_newest_first_and_never_repeat_or_skip_one(people, monkeypatch):
    monkeypatch.setattr(conversation_service, 'PAGE', 2)
    client, db, ids = people['client'], people['db'], people['ids']
    ok(send(client, people['url'], 'Project message'), 201)
    now = datetime.now().replace(microsecond=0)
    db.query(ProjectMessage).filter_by(project_id=people['project_id']).update({'created_at': now})
    # Three in the same second as the project message, then one older and one newer.
    for index, at in enumerate((now, now, now, now - timedelta(days=1), now + timedelta(minutes=1))):
        db.add(ContactMessage(sender_id=ids['client'], sender_name='Client Client', sender_email='', source='client',
                              subject=f'Question {index}', message='A question for VED.', created_at=at))
        db.flush()
    pages, before = [], None
    while True:
        page = ok(client.get(URL, params={'before': before} if before else {}))
        pages.append([item['title'] for item in page['items']])
        before = page['next_before']
        if before is None:
            break
    shown = [title for page in pages for title in page]
    assert [len(page) for page in pages] == [2, 2, 2]
    assert shown == ['Question 4', 'Question 2', 'Question 1', 'Question 0', shown[4], 'Question 3']
    assert shown[4].startswith('Messages ')
    only = ok(client.get(URL, params={'kind': 'contact', 'before': f'{now.isoformat()}~project~{people["project_id"]}'}))
    assert [item['title'] for item in only['items']] == ['Question 3']


def test_bad_requests_and_signed_out_visitors_are_refused(people, flow):  # noqa: F811
    assert flow['browser']().get(URL).status_code == 401
    for before in ('yesterday', '2026-12-24T00:00:00~other~1', '2026-12-24T00:00:00~project~x', '~~'):
        assert people['client'].get(URL, params={'before': before}).status_code == 422
    assert people['client'].get(URL, params={'kind': 'other'}).status_code == 422


def test_the_number_of_queries_does_not_grow_with_the_list(people):
    client, db, ids = people['client'], people['db'], people['ids']
    ok(send(client, people['url'], 'Hello'), 201)

    def queries():
        count = []
        listener = lambda *args: count.append(1)  # noqa: E731
        event.listen(get_engine(), 'before_cursor_execute', listener)
        try:
            ok(client.get(URL))
        finally:
            event.remove(get_engine(), 'before_cursor_execute', listener)
        return len(count)
    few = queries()
    db.add_all(ContactMessage(sender_id=ids['client'], sender_name='Client Client', sender_email='', source='client',
                              subject=f'Question {index}', message='A question for VED.') for index in range(12))
    db.flush()
    assert queries() == few > 0
