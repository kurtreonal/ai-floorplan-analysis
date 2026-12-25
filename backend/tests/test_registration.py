"""U3: register with a form. A code proves the email, then an Admin opens a CLIENT account.

Everything runs over HTTP in one rolled-back transaction on ``ved_electrical_verify``. People
are made up, passwords are random per run and no email leaves the machine.
"""
from datetime import datetime, timedelta
from secrets import token_urlsafe
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db, get_engine
from app.main import create_app
from app.models import Role, User
from app.models.account_security import AccountEmail, AdminActivity, EmailChallenge
from app.models.account_signup import AccountRegistration, AccountSignupRequest
from app.models.client_workflow import LocalCredential
from app.services import local_accounts
from app.services.local_accounts import hash_password
from tests.managed_accounts import client_role

ORIGIN = 'http://localhost:5173'
PASSWORD, OTHER, ADMIN_PASSWORD, SMTP = (token_urlsafe(12) for _ in range(4))
WAITING = 'VED has not opened your account yet. We will email you when it is ready.'


@pytest.fixture(scope='module', autouse=True)
def tables():
    # Own connection, before any test transaction opens: MySQL DDL commits implicitly.
    engine = get_engine()
    assert engine.url.database == 'ved_electrical_verify'
    for model in (AccountSignupRequest, AccountRegistration):
        model.__table__.create(engine, checkfirst=True)


class Site:
    def __init__(self, db, app, sent):
        self.db, self.app, self.sent = db, app, sent
        self.email = f'liza-{uuid4().hex[:10]}@example.test'

    def browser(self):
        return TestClient(self.app, headers={'Origin': ORIGIN})

    def form(self, **changes):
        return {'first_name': 'Liza', 'middle_name': None, 'last_name': 'Ramos', 'email': self.email,
                'phone_number': '0917 555 0142', 'location': 'Imus, Cavite', 'password': PASSWORD, **changes}

    def code(self):
        """The last code that was emailed."""
        return next(text for _, subject, text in reversed(self.sent) if 'verification code' in subject).split('code is ')[1][:5]

    def forget_minute(self):
        """Pretend the last code was sent over a minute ago."""
        local_accounts._attempts.clear()
        for row in self.db.scalars(select(AccountRegistration)):
            row.created_at -= timedelta(seconds=61)
        self.db.flush()

    def register(self, browser, **changes):
        reply = browser.post('/api/auth/register', json=self.form(**changes))
        assert reply.status_code == 201, reply.text
        return reply.json()

    def confirmed(self):
        browser = self.browser()
        challenge = self.register(browser)
        reply = browser.post('/api/auth/register/confirm', json={'challenge_id': challenge['challenge_id'], 'code': self.code()})
        assert (reply.status_code, reply.json()) == (200, {'status': 'pending'})
        return browser

    def sign_in(self, name, password):
        return self.browser().post('/api/auth/password-login', json={'username': name, 'password': password})

    def admin(self):
        name = f'admin-{uuid4().hex[:10]}'
        user = User(oauth_provider='local', oauth_subject=uuid4().hex, display_name='Test Admin',
                    role_id=self.db.scalar(select(Role.id).where(Role.name == 'ADMIN')))
        self.db.add(user); self.db.flush()
        self.db.add(LocalCredential(user_id=user.id, username=name, password_hash=hash_password(ADMIN_PASSWORD))); self.db.flush()
        browser = self.browser()
        assert browser.post('/api/auth/password-login', json={'username': name, 'password': ADMIN_PASSWORD}).status_code == 200
        return browser

    def request(self, admin):
        return next(item for item in admin.get('/api/admin/signup-requests').json() if item['email'] == self.email)

    def users(self):
        return self.db.scalar(select(func.count()).select_from(User))


@pytest.fixture
def site(monkeypatch):
    base = get_settings()
    settings = Settings(_env_file=None, app_env='development', database_url=base.database_url,
        session_secret='registration-test-session-secret-0123456789', cors_allowed_origins=ORIGIN, frontend_url=ORIGIN,
        smtp_host='smtp.invalid', smtp_username='sender@example.test', smtp_password=SMTP, smtp_from_email='sender@example.test',
        auto_start_demo_worker=False, auto_start_interpretation_worker=False)
    sent = []
    monkeypatch.setattr('app.services.email_security.deliver', lambda settings, email, subject, text: sent.append((email, subject, text)))
    local_accounts._attempts.clear()
    connection = get_engine().connect()
    transaction = connection.begin()
    db = Session(bind=connection, join_transaction_mode='create_savepoint', expire_on_commit=False)
    try:
        client_role(db)  # the verification schema seeds only ADMIN and DESIGNER
        app = create_app(settings)
        app.dependency_overrides[get_db] = lambda: (yield db)
        yield Site(db, app, sent)
    finally:
        db.close(); transaction.rollback(); connection.close()
        local_accounts._attempts.clear()


def test_a_registration_becomes_a_client_only_after_an_admin_opens_it(site):
    before = site.users()
    site.confirmed()
    assert site.users() == before  # nobody has an account yet

    waiting = site.sign_in(site.email, PASSWORD)
    assert waiting.status_code == 403
    assert waiting.json()['detail']['error'] == {'code': 'ACCOUNT_WAITING', 'message': WAITING}

    admin = site.admin()
    item = site.request(admin)
    assert (item['source'], item['status'], item['name']) == ('form', 'pending', 'Liza Ramos')
    assert (item['phone_number'], item['location']) == ('0917 555 0142', 'Imus, Cavite')
    opened = admin.post(f"/api/admin/signup-requests/{item['id']}/activate")
    assert opened.status_code == 200 and opened.json()['emailed'] is True

    user = site.db.get(User, opened.json()['user_id'])
    assert user.role.name == 'CLIENT' and user.email == site.email and user.display_name == 'Liza Ramos'
    assert user.profile_details == {'first_name': 'Liza', 'middle_name': None, 'last_name': 'Ramos',
                                    'phone_number': '0917 555 0142', 'location': 'Imus, Cavite'}
    assert site.db.scalar(select(AccountEmail.verified).where(AccountEmail.user_id == user.id)) is True
    signed_in = site.sign_in(site.email, PASSWORD)
    assert signed_in.status_code == 200 and signed_in.json()['role'] == 'CLIENT'
    assert site.sent[-1][:2] == (site.email, 'Your VED account is open')
    # The form is gone once it is used, and a second click cannot open a second account.
    assert not site.db.scalars(select(AccountRegistration).where(AccountRegistration.email == site.email)).all()
    assert admin.post(f"/api/admin/signup-requests/{item['id']}/activate").status_code == 409
    [log] = site.db.scalars(select(AdminActivity).where(AdminActivity.action == 'CLIENT_SIGNUP_ACTIVATED', AdminActivity.target_id == user.id))
    assert site.email not in log.summary


@pytest.mark.parametrize('extra', [{'role': 'ADMIN'}, {'role': 'DESIGNER'}, {'role_id': 1}, {'is_admin': True}, {'user_id': 1}])
def test_a_registration_cannot_ask_for_a_role(site, extra):
    assert site.browser().post('/api/auth/register', json=site.form(**extra)).status_code == 422
    assert site.sent == [] and not site.db.scalars(select(AccountRegistration).where(AccountRegistration.email == site.email)).all()


def test_a_role_slipped_into_the_stored_form_is_ignored(site):
    site.confirmed()
    row = site.db.scalar(select(AccountRegistration).where(AccountRegistration.email == site.email))
    row.details = {**row.details, 'role': 'ADMIN', 'role_id': 1}
    site.db.flush()
    admin = site.admin()
    opened = admin.post(f"/api/admin/signup-requests/{site.request(admin)['id']}/activate").json()
    assert site.db.get(User, opened['user_id']).role.name == 'CLIENT'


def test_only_an_admin_can_open_an_account(site):
    visitor = site.confirmed()
    item = site.request(site.admin())
    for action in ('activate', 'reject'):
        assert visitor.post(f"/api/admin/signup-requests/{item['id']}/{action}").status_code == 401
    assert site.request(site.admin())['status'] == 'pending'


def test_the_password_is_never_stored_or_logged(site, caplog):
    site.confirmed()
    row = site.db.scalar(select(AccountRegistration).where(AccountRegistration.email == site.email))
    assert row.password_hash.startswith('scrypt$')
    assert PASSWORD not in str([row.password_hash, row.details, row.code_digest]) + caplog.text + str(site.sent)


def test_a_wrong_password_never_shows_that_a_registration_is_waiting(site):
    site.confirmed()
    wrong, unknown = site.sign_in(site.email, OTHER), site.sign_in('nobody@example.test', OTHER)
    assert (wrong.status_code, wrong.json()) == (unknown.status_code, unknown.json()) == (401, unknown.json())


def test_wrong_codes_run_out_and_a_code_works_only_in_the_same_browser(site):
    browser = site.browser()
    challenge = site.register(browser)
    right = {'challenge_id': challenge['challenge_id'], 'code': site.code()}
    wrong = {**right, 'code': '00000' if right['code'] != '00000' else '11111'}
    assert site.browser().post('/api/auth/register/confirm', json=right).status_code == 400
    for _ in range(5):
        assert browser.post('/api/auth/register/confirm', json=wrong).json()['detail'] == 'The code is incorrect. Check all five digits.'
    assert browser.post('/api/auth/register/confirm', json=right).json()['detail'] == 'This code is invalid or expired. Request a new code.'
    assert not site.db.scalars(select(AccountSignupRequest).where(AccountSignupRequest.email == site.email)).all()


def test_an_expired_code_does_not_work(site):
    browser = site.browser()
    challenge = site.register(browser)
    site.db.get(AccountRegistration, challenge['challenge_id']).code_expires_at -= timedelta(minutes=6)
    site.db.flush()
    reply = browser.post('/api/auth/register/confirm', json={'challenge_id': challenge['challenge_id'], 'code': site.code()})
    assert reply.status_code == 400 and 'expired' in reply.json()['detail']


def test_registering_again_replaces_the_first_form(site):
    site.confirmed()
    browser = site.browser()
    assert browser.post('/api/auth/register', json=site.form()).status_code == 429  # one code a minute
    site.forget_minute()
    challenge = site.register(browser, last_name='Santos', password=OTHER)
    # Until the new code is entered, the confirmed form stays as it was.
    assert site.sign_in(site.email, PASSWORD).status_code == 403
    browser.post('/api/auth/register/confirm', json={'challenge_id': challenge['challenge_id'], 'code': site.code()})
    [request] = site.db.scalars(select(AccountSignupRequest).where(AccountSignupRequest.email == site.email)).all()
    assert (request.name, request.status) == ('Liza Santos', 'pending')
    assert site.sign_in(site.email, OTHER).status_code == 403 and site.sign_in(site.email, PASSWORD).status_code == 401


def test_an_email_with_an_account_gets_the_same_reply_and_its_owner_is_told(site):
    fresh = site.browser().post('/api/auth/register', json=site.form(email=f'new-{uuid4().hex[:8]}@example.test'))
    owner = User(oauth_provider='local', oauth_subject=uuid4().hex, email=site.email.upper(), display_name='Owner',
                 role_id=site.db.scalar(select(Role.id).where(Role.name == 'DESIGNER')))
    site.db.add(owner); site.db.flush()
    before, browser = site.users(), site.browser()
    taken = browser.post('/api/auth/register', json=site.form())
    assert taken.status_code == fresh.status_code == 201 and set(taken.json()) == set(fresh.json())
    assert site.sent[-1][:2] == (site.email, 'You already have a VED account')
    row = site.db.get(AccountRegistration, taken.json()['challenge_id'])
    assert (row.password_hash, row.details) == ('', {})
    reply = browser.post('/api/auth/register/confirm', json={'challenge_id': taken.json()['challenge_id'], 'code': '12345'})
    assert reply.json()['detail'] == 'The code is incorrect. Check all five digits.'
    assert browser.post('/api/auth/register', json=site.form()).status_code == 429  # the same wait too
    assert site.users() == before


def test_an_account_made_in_the_meantime_is_not_doubled(site):
    site.confirmed()
    site.db.add(User(oauth_provider='local', oauth_subject=uuid4().hex, email=site.email, display_name='Made by Admin',
                     role_id=site.db.scalar(select(Role.id).where(Role.name == 'CLIENT'))))
    site.db.flush()
    admin = site.admin()
    reply = admin.post(f"/api/admin/signup-requests/{site.request(admin)['id']}/activate")
    assert reply.status_code == 409 and 'already exists' in reply.json()['detail']


def test_a_rejected_registration_is_erased_and_stays_blocked(site):
    site.confirmed()
    admin = site.admin()
    assert admin.post(f"/api/admin/signup-requests/{site.request(admin)['id']}/reject").json() == {'status': 'rejected'}
    assert not site.db.scalars(select(AccountRegistration).where(AccountRegistration.email == site.email)).all()
    assert site.sign_in(site.email, PASSWORD).status_code == 401
    site.forget_minute()
    browser = site.browser()
    challenge = site.register(browser)  # the reply does not say so before the email is proven
    reply = browser.post('/api/auth/register/confirm', json={'challenge_id': challenge['challenge_id'], 'code': site.code()})
    assert reply.status_code == 403 and 'did not open an account' in reply.json()['detail']
    assert [item['status'] for item in admin.get('/api/admin/signup-requests').json() if item['email'] == site.email] == ['rejected']


def test_unconfirmed_forms_are_erased_after_a_day(site):
    challenge = site.register(site.browser())
    site.db.get(AccountRegistration, challenge['challenge_id']).created_at -= timedelta(days=1, minutes=1)
    site.db.flush()
    site.register(site.browser(), email=f'next-{uuid4().hex[:8]}@example.test')
    assert not site.db.scalars(select(AccountRegistration).where(AccountRegistration.email == site.email)).all()


@pytest.mark.parametrize('change', [{'first_name': ' '}, {'last_name': ''}, {'phone_number': '12345'}, {'location': ''},
                                    {'password': 'short'}, {'email': 'liza'}])
def test_the_server_checks_every_required_field(site, change):
    reply = site.browser().post('/api/auth/register', json=site.form(**change))
    assert reply.status_code == 422 and site.sent == []
    assert str(change.get('password', 'no-password')) not in reply.text


def test_registration_needs_the_ved_site_and_working_email(site):
    assert TestClient(site.app, headers={'Origin': 'https://evil.invalid'}).post('/api/auth/register', json=site.form()).status_code == 403
    site.app.state.settings.smtp_host = None
    reply = site.browser().post('/api/auth/register', json=site.form())
    assert reply.status_code == 503 and 'Contact VED' in reply.json()['detail']


def test_forgot_password_answers_the_same_for_known_and_unknown_names(site):
    """Before U3 a second request within a minute was refused only when the account existed."""
    name = f'person-{uuid4().hex[:8]}'
    user = User(oauth_provider='local', oauth_subject=uuid4().hex, email=site.email, display_name='Person',
                role_id=site.db.scalar(select(Role.id).where(Role.name == 'DESIGNER')))
    site.db.add(user); site.db.flush()
    site.db.add(LocalCredential(user_id=user.id, username=name, password_hash=hash_password(PASSWORD))); site.db.flush()

    def ask(browser, identifier):
        reply = browser.post('/api/auth/recover', json={'identifier': identifier})
        return reply.status_code, sorted(reply.json())

    known, unknown = site.browser(), site.browser()
    assert ask(known, name) == ask(unknown, 'nobody-here')
    assert ask(known, name) == ask(unknown, 'nobody-here') and ask(known, name)[0] == 429
    # The same account under its email address, and an unknown address.
    assert ask(known, site.email) == ask(unknown, 'nobody@example.test')
    assert len([mail for mail in site.sent if mail[0] == site.email]) == 1

    # A guessed code gets the same answers too.
    def guess(browser):
        challenge = browser.post('/api/auth/recover', json={'identifier': uuid4().hex}).json()['challenge_id']
        return [browser.post('/api/auth/verify-code', json={'challenge_id': challenge, 'code': '12345'}).json()['detail'] for _ in range(6)]
    assert guess(unknown) == ['The code is incorrect. Check all five digits.'] * 5 + ['This code is invalid or expired. Request a new code.']


def person(email, username=None):
    password = token_urlsafe(12)
    return dict(username=username or f'user-{uuid4().hex[:10]}', password=password, confirm_password=password, first_name='Test',
                last_name='Person', email=email, phone_number='0917 555 0100', location='Imus, Cavite', role='CLIENT')


def test_an_email_address_belongs_to_one_account(site):
    admin, first, other = site.admin(), person(site.email), person(f'other-{uuid4().hex[:8]}@example.test')
    assert admin.post('/api/admin/accounts', json=first).status_code == 201
    # The same address again, in other letters, as an email or as a username.
    for again in (person(site.email.upper()), person(None, username=site.email)):
        reply = admin.post('/api/admin/accounts', json=again)
        assert (reply.status_code, reply.json()['detail']) == (409, 'Another VED account already uses this email address.')
    made = admin.post('/api/admin/accounts', json=other)
    assert made.status_code == 201
    row = next(item for item in admin.get('/api/admin/accounts').json() if item['id'] == made.json()['id'])
    edit = {key: value for key, value in other.items() if key not in ('password', 'confirm_password')} | {
        'disabled': False, 'expected_revision': row['revision']}
    url = f"/api/admin/accounts/{row['id']}"
    assert admin.put(url, json=edit | {'email': site.email}).status_code == 409
    assert admin.put(url, json=edit | {'username': site.email}).status_code == 409
    assert admin.put(url, json=edit | {'location': 'Bacoor, Cavite'}).status_code == 200  # its own address is no clash
    assert site.sign_in(site.email, first['password']).status_code == 200


def test_an_old_address_stops_working_once_an_admin_changes_it(site):
    site.confirmed()
    admin = site.admin()
    user_id = admin.post(f"/api/admin/signup-requests/{site.request(admin)['id']}/activate").json()['user_id']
    row = next(item for item in admin.get('/api/admin/accounts').json() if item['id'] == user_id)
    new = f'new-{uuid4().hex[:8]}@example.test'
    edit = {key: value for key, value in person(new, row['username']).items() if key not in ('password', 'confirm_password')} | {
        'disabled': False, 'expected_revision': row['revision']}
    assert admin.put(f'/api/admin/accounts/{user_id}', json=edit).status_code == 200
    assert site.sign_in(new, PASSWORD).status_code == 200
    assert site.sign_in(site.email, PASSWORD).status_code == 401
    # The address is free again for the person it belongs to.
    assert admin.post('/api/admin/accounts', json=person(site.email)).status_code == 201


def test_a_google_request_with_a_known_email_opens_no_second_account(site):
    admin, first = site.admin(), person(site.email)
    assert admin.post('/api/admin/accounts', json=first).status_code == 201
    site.db.add(AccountSignupRequest(provider='google', subject=uuid4().hex, email=site.email, name='Liza Ramos',
                                     status='pending', last_seen_at=datetime.now()))
    site.db.flush()
    request, before = site.request(admin), site.users()
    reply = admin.post(f"/api/admin/signup-requests/{request['id']}/activate")
    assert reply.status_code == 409 and 'connect Google in Settings' in reply.json()['detail']
    assert site.users() == before and site.request(admin)['status'] == 'pending'
    assert site.sign_in(site.email, first['password']).status_code == 200


def test_nobody_can_take_over_the_address_of_someone_else(site):
    admin, first, other = site.admin(), person(site.email), person(f'other-{uuid4().hex[:8]}@example.test')
    for details in (first, other):
        assert admin.post('/api/admin/accounts', json=details).status_code == 201
    browser = site.browser()
    assert browser.post('/api/auth/password-login', json={key: other[key] for key in ('username', 'password')}).status_code == 200
    challenge = browser.post('/api/auth/password-code').json()['challenge_id']
    change = dict(password=OTHER, confirm_password=OTHER, challenge_id=challenge, code=site.code())
    reply = browser.put('/api/auth/credentials', json=change | {'username': site.email})
    assert reply.status_code == 422 and 'your own' in reply.json()['detail']
    for row in site.db.scalars(select(EmailChallenge)):
        row.created_at -= timedelta(seconds=61)
    site.db.flush()
    challenge = browser.post('/api/auth/emails', json={'email': site.email}).json()['challenge_id']
    reply = browser.post('/api/auth/verify-code', json={'challenge_id': challenge, 'code': site.code()})
    assert reply.status_code == 409
    assert site.sign_in(site.email, first['password']).status_code == 200


def test_the_list_shows_when_someone_registered_in_local_time(site):
    site.confirmed()
    request = site.request(site.admin())
    for key in ('created_at', 'last_seen_at'):
        assert abs(datetime.now() - datetime.fromisoformat(request[key])) < timedelta(minutes=5)
