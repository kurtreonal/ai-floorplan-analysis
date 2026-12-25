// What the sign-in pages say when something goes wrong. No message tells whether an account exists.
export const MESSAGES = {
  empty: { title: 'Enter your email or username, and your password.' },
  incorrect: { title: 'Email, username or password is incorrect.', text: 'Check them and try again, or reset your password.' },
  waiting: { variant: 'warning', title: 'VED has not opened your account yet.', text: 'We will email you when it is ready.' },
  signInFirst: { variant: 'default', title: 'Sign in to continue.', text: 'You are signed out of VED.' },
  unavailable: { title: 'VED cannot sign you in right now.', text: 'Try again in a few minutes. What you typed stays here.' },
  codeExpired: { title: 'This code no longer works.', text: 'A code works once, for 5 minutes.' },
}
const TOO_MANY = { title: 'Too many attempts. Try again in 15 minutes.', text: 'This keeps other people out of your account.' }

// Why the server sent the browser back to sign-in (backend/app/core/auth_errors.py).
const RETURNED = {
  'account-pending': { ...MESSAGES.waiting, text: 'We will email you when it is ready. If you already have a VED account, sign in with your password, then connect Google in your settings.' },
  'account-not-provisioned': { title: 'This Google account cannot sign in to VED.', text: 'Use your email or username, or contact VED.' },
}

/** The message for the reason in the address, for example #/signin?auth_error=account-pending. */
export function returnedMessage(hash = window.location.hash) {
  const query = new URLSearchParams(hash.split('?')[1] ?? '')
  const reason = query.get('auth_error')
  if (reason || query.has('error')) return RETURNED[reason] ?? { title: 'Google sign-in did not finish.', text: 'Try again, or use your password.' }
  return query.get('reason') === 'authentication-required' ? MESSAGES.signInFirst : null
}

/** The message for a failed request. */
export function failureMessage(failure, unavailable = MESSAGES.unavailable) {
  if (failure.code === 'ACCOUNT_WAITING') return MESSAGES.waiting
  if (failure.status === 429 && /^too many/i.test(failure.message)) return TOO_MANY
  if (!failure.status || failure.status >= 500) return unavailable
  return { title: failure.message }
}
