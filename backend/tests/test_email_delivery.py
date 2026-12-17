"""SMTP delivery for VED codes: a rejected sender password is reported as such, not as a generic failure."""
import smtplib
import unittest
from secrets import token_urlsafe
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException

from app.services import email_security

SENDER_SECRET = token_urlsafe(12)
SESSION_SECRET = token_urlsafe(24)


class FakeSecret:
    def __init__(self, value):
        self.value = value

    def get_secret_value(self):
        return self.value


def settings():
    return SimpleNamespace(smtp_host='smtp.example.test', smtp_port=587, smtp_implicit_tls=False,
                           smtp_username='sender@example.test', smtp_password=FakeSecret(SENDER_SECRET),
                           smtp_from_email='sender@example.test', session_secret=FakeSecret(SESSION_SECRET))


class FakeSMTP:
    """Mimics Gmail: AUTH PLAIN answers 535 for a bad password; AUTH LOGIN afterwards drops the connection."""
    accept = True
    offered = 'LOGIN PLAIN XOAUTH2'
    instances = []

    def __init__(self, *args, **kwargs):
        self.esmtp_features, self.sent, self.methods = {}, [], []
        FakeSMTP.instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def starttls(self, context=None):
        pass

    def ehlo_or_helo_if_needed(self):
        self.esmtp_features = {'auth': self.offered}

    def auth_plain(self, challenge=None):
        return f'\0{self.user}\0{self.password}'

    def auth(self, mechanism, authobject, *, initial_response_ok=True):
        self.methods.append(mechanism)
        authobject()
        if not self.accept:
            raise smtplib.SMTPAuthenticationError(535, b'5.7.8 Username and Password not accepted.')
        return (235, b'Accepted')

    def login(self, user, password):
        self.methods.append('login()')
        if not self.accept:
            raise smtplib.SMTPServerDisconnected('Connection unexpectedly closed')
        return (235, b'Accepted')

    def send_message(self, message):
        self.sent.append(message)


class EmailDeliveryTests(unittest.TestCase):
    def setUp(self):
        FakeSMTP.instances, FakeSMTP.accept, FakeSMTP.offered = [], True, 'LOGIN PLAIN XOAUTH2'
        patcher = patch('app.services.email_security.smtplib.SMTP', FakeSMTP)
        patcher.start(); self.addCleanup(patcher.stop)

    def test_sends_the_code_after_a_plain_sign_in(self):
        email_security.send(settings(), 'user@example.test', '12345')
        client = FakeSMTP.instances[0]
        self.assertEqual(client.methods, ['PLAIN'])
        self.assertEqual(len(client.sent), 1)
        self.assertIn('12345', client.sent[0].get_content())
        self.assertIsNone(client.password)

    def test_rejected_sender_password_is_named_and_logged_without_secrets(self):
        FakeSMTP.accept = False
        with self.assertLogs('app.services.email_security', 'WARNING') as logs, self.assertRaises(HTTPException) as raised:
            email_security.send(settings(), 'user@example.test', '12345')
        self.assertEqual(raised.exception.status_code, 503)
        self.assertIn('rejected the VED sender account', raised.exception.detail)
        self.assertEqual(FakeSMTP.instances[0].methods, ['PLAIN'])  # no AUTH LOGIN retry that hides the 535
        joined = ' '.join(logs.output)
        self.assertIn('535', joined)
        self.assertNotIn(SENDER_SECRET, joined)
        self.assertNotIn('12345', joined)

    def test_server_without_plain_uses_the_standard_login(self):
        FakeSMTP.offered = 'LOGIN'
        email_security.send(settings(), 'user@example.test', '12345')
        self.assertEqual(FakeSMTP.instances[0].methods, ['login()'])

    def test_other_delivery_failures_keep_the_generic_message(self):
        FakeSMTP.offered, FakeSMTP.accept = 'LOGIN', False
        with self.assertLogs('app.services.email_security', 'WARNING'), self.assertRaises(HTTPException) as raised:
            email_security.send(settings(), 'user@example.test', '12345')
        self.assertIn('could not be delivered', raised.exception.detail)


if __name__ == '__main__':
    unittest.main()
