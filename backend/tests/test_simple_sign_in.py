"""Simple sign-in: username or email + password, and email codes for password changes."""
import unittest
from unittest.mock import patch
from secrets import token_urlsafe
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db, get_engine
from app.main import create_app
from app.models import Role, User
from app.models.account_security import AccountEmail, AdminActivity, EmailChallenge
from app.models.client_workflow import LocalCredential
from app.services import local_accounts
from app.services.local_accounts import hash_password

ORIGIN = 'http://localhost:5173'
# Throwaway values generated per run, so no password-like literal is committed.
FIRST, NEW, CHANGED, WRONG, SMTP = (token_urlsafe(12) for _ in range(5))
SHORT = token_urlsafe(12)[:7]


class SimpleSignInTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base = get_settings()
        settings = Settings(_env_file=None, app_env='development', database_url=base.database_url,
            oauth_provider='synthetic', oauth_client_id='c', oauth_client_secret='s',
            oauth_redirect_uri='http://localhost:8000/api/auth/callback',
            oauth_discovery_url='https://provider.invalid/.well-known/openid-configuration',
            oauth_scopes='openid profile email', session_secret='simple-sign-in-test-session-secret-0123456789',
            cors_allowed_origins=ORIGIN, smtp_host='smtp.invalid', smtp_username='sender@example.test',
            smtp_password=SMTP, smtp_from_email='sender@example.test')
        cls.connection = get_engine().connect()
        cls.transaction = cls.connection.begin()
        cls.db = Session(bind=cls.connection, expire_on_commit=False)
        role = cls.db.scalar(select(Role).where(Role.name == 'DESIGNER'))
        marker = uuid4().hex[:10]
        cls.email = f'person-{marker}@example.test'
        cls.username = f'person-{marker}'
        cls.user = User(oauth_provider='local', oauth_subject=f'local-{marker}', email=cls.email,
            display_name='Sign-in Person', role_id=role.id)
        cls.db.add(cls.user); cls.db.flush()
        cls.db.add(LocalCredential(user_id=cls.user.id, username=cls.username, password_hash=hash_password(FIRST)))
        cls.db.flush()
        app = create_app(settings)
        app.dependency_overrides[get_db] = lambda: (yield cls.db)
        cls.client = TestClient(app, headers={'Origin': ORIGIN})

    @classmethod
    def tearDownClass(cls):
        cls.client.close(); cls.db.close()
        if cls.transaction.is_active:
            cls.transaction.rollback()
        cls.connection.close()

    def setUp(self):
        local_accounts._attempts.clear()
        self.client.cookies.clear()
        self.sent = []
        sender = patch('app.services.email_security.send', side_effect=lambda settings, email, code: self.sent.append((email, code)))
        sender.start(); self.addCleanup(sender.stop)
        self.db.execute(delete(EmailChallenge).where(EmailChallenge.user_id == self.user.id))  # per-account send limit
        credential = self.db.scalar(select(LocalCredential).where(LocalCredential.user_id == self.user.id))
        credential.password_hash, credential.failed_attempts, credential.locked_until = hash_password(FIRST), 0, None
        self.db.flush()

    def login(self, identifier, password):
        return self.client.post('/api/auth/password-login', json={'username': identifier, 'password': password})

    def test_sign_in_with_username_or_email_and_no_device_code(self):
        self.assertEqual(self.login(self.username, FIRST).status_code, 200)
        self.client.cookies.clear()
        response = self.login(self.email.upper(), FIRST)
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('verification_required', response.json())
        self.assertEqual(self.login(self.email, WRONG).status_code, 401)
        self.assertEqual(self.sent, [])

    def test_forgot_password_sends_code_to_account_email_without_prior_verification(self):
        self.assertFalse(self.db.scalars(select(AccountEmail).where(AccountEmail.user_id == self.user.id, AccountEmail.verified.is_(True))).all())
        challenge = self.client.post('/api/auth/recover', json={'identifier': self.username}).json()
        self.assertNotIn('destination', challenge)
        self.assertEqual([email for email, _ in self.sent], [self.email])
        verified = self.client.post('/api/auth/verify-code', json={'challenge_id': challenge['challenge_id'], 'code': self.sent[0][1]})
        self.assertEqual(verified.json(), {'status': 'password_reset_ready'})
        reset = self.client.post('/api/auth/reset-password', json={'password': NEW, 'confirm_password': NEW})
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(self.login(self.email, NEW).status_code, 200)

    def test_forgot_password_reply_is_the_same_for_unknown_accounts(self):
        reply = self.client.post('/api/auth/recover', json={'identifier': 'nobody@example.test'})
        self.assertEqual(reply.status_code, 200)
        self.assertEqual(set(reply.json()), {'challenge_id', 'expires_in', 'resend_after'})
        self.assertEqual(self.sent, [])

    def test_change_password_with_emailed_code_and_no_current_password(self):
        self.assertEqual(self.login(self.username, FIRST).status_code, 200)
        reply = self.client.post('/api/auth/password-code')
        challenge = reply.json()
        self.assertEqual(reply.status_code, 200, challenge)
        self.assertEqual(challenge['destination'], self.email[:2] + '***@example.test')
        body = {'username': self.username, 'password': CHANGED, 'confirm_password': CHANGED,
                'challenge_id': challenge['challenge_id'], 'code': self.sent[0][1]}
        self.assertEqual(self.client.put('/api/auth/credentials', json=body).status_code, 200)
        self.client.cookies.clear()
        self.assertEqual(self.login(self.username, CHANGED).status_code, 200)

    def forget_addresses(self):
        """Later tests expect an account whose email was never verified."""
        self.db.execute(delete(EmailChallenge).where(EmailChallenge.user_id == self.user.id))
        self.db.execute(delete(AccountEmail).where(AccountEmail.user_id == self.user.id))
        self.db.flush()

    def test_account_shows_when_the_password_last_changed_and_never_logs_it(self):
        self.addCleanup(self.forget_addresses)
        self.db.execute(delete(AdminActivity).where(AdminActivity.target_type == 'user', AdminActivity.target_id == self.user.id))
        self.assertEqual(self.login(self.username, FIRST).status_code, 200)
        # Unknown until a change is recorded: the date is never guessed.
        self.assertIsNone(self.client.get('/api/auth/methods').json()['password_changed_at'])
        challenge = self.client.post('/api/auth/password-code').json()
        body = {'username': self.username, 'password': CHANGED, 'confirm_password': CHANGED, 'challenge_id': challenge['challenge_id']}
        wrong = '00000' if self.sent[0][1] != '00000' else '11111'
        self.assertEqual(self.client.put('/api/auth/credentials', json={**body, 'code': wrong}).status_code, 400)
        self.assertIsNone(self.client.get('/api/auth/methods').json()['password_changed_at'])
        self.assertEqual(self.client.put('/api/auth/credentials', json={**body, 'code': self.sent[0][1]}).status_code, 200)
        first = self.client.get('/api/auth/methods').json()['password_changed_at']
        self.assertIsNotNone(first)
        # Forgot password counts too (a second code normally has to wait a minute).
        self.db.execute(delete(EmailChallenge).where(EmailChallenge.user_id == self.user.id))
        challenge = self.client.post('/api/auth/recover', json={'identifier': self.username}).json()
        self.client.post('/api/auth/verify-code', json={'challenge_id': challenge['challenge_id'], 'code': self.sent[1][1]})
        self.assertEqual(self.client.post('/api/auth/reset-password', json={'password': NEW, 'confirm_password': NEW}).status_code, 200)
        self.assertEqual(self.login(self.username, NEW).status_code, 200)
        self.assertGreaterEqual(self.client.get('/api/auth/methods').json()['password_changed_at'], first)
        rows = self.db.scalars(select(AdminActivity).where(AdminActivity.target_type == 'user', AdminActivity.target_id == self.user.id)).all()
        self.assertEqual([(row.action, row.actor_id) for row in rows], [('PASSWORD_CHANGED', self.user.id)] * 2)
        for row in rows:
            for secret in (FIRST, NEW, CHANGED, self.sent[0][1], self.sent[1][1]):
                self.assertNotIn(secret, row.summary)

    def test_change_password_rejects_a_wrong_code_and_short_passwords(self):
        self.assertEqual(self.login(self.username, FIRST).status_code, 200)
        challenge = self.client.post('/api/auth/password-code').json()
        wrong = '00000' if self.sent[0][1] != '00000' else '11111'
        body = {'username': self.username, 'password': CHANGED, 'confirm_password': CHANGED,
                'challenge_id': challenge['challenge_id'], 'code': wrong}
        self.assertEqual(self.client.put('/api/auth/credentials', json=body).status_code, 400)
        short = {**body, 'password': SHORT, 'confirm_password': SHORT, 'code': self.sent[0][1]}
        self.assertEqual(self.client.put('/api/auth/credentials', json=short).status_code, 422)


if __name__ == '__main__':
    unittest.main()
