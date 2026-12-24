import { useEffect, useState } from 'react'
import { beginOAuthSignIn } from '../../api/auth.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from '../../components/ui/alert-dialog.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '../../components/ui/dialog.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { CodeField, PasswordField, TextField } from '../auth/AuthFields.jsx'
import { messageDay } from '../messages/messageDate.js'

const CODE_ERROR = 'Enter the 5 numbers from the email.'

function changedOn(value) {
  if (!value) return ''
  const day = messageDay(value)
  return ` Last changed ${day === 'Today' ? 'today' : `on ${day}`}.`
}

/** The email, password and Google of the signed-in person. A new email or password needs a code
 *  sent by email, never the old password. */
export function AccountSignInSettings() {
  const [methods, setMethods] = useState(null)
  const [editing, setEditing] = useState(null) // password | email | google
  const [challenge, setChallenge] = useState(null)
  const [errors, setErrors] = useState({}), [failure, setFailure] = useState(''), [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    workflowRequest('/auth/methods', { signal: controller.signal }).then(setMethods).catch(problem => { if (problem.name !== 'AbortError') setFailure(problem.message) })
    return () => controller.abort()
  }, [])

  async function run(action) {
    setBusy(true); setErrors({}); setFailure('')
    try { await action() } catch (problem) { setFailure(problem.message) } finally { setBusy(false) }
  }
  function open(value) { setErrors({}); setFailure(''); setNotice(''); setChallenge(null); setEditing(value) }
  function close() { if (!busy) { setEditing(null); setChallenge(null); setErrors({}); setFailure('') } }
  function finish(message, change) { setMethods(current => ({ ...current, ...change })); setEditing(null); setChallenge(null); setNotice(message) }
  // Shows what is wrong beside each field and goes to the first one.
  function refuse(form, wrong) {
    const [first] = Object.keys(wrong)
    if (first) { setErrors(wrong); form.elements[first].focus() }
    return Boolean(first)
  }
  const sendPasswordCode = () => run(async () => setChallenge(await workflowRequest('/auth/password-code', { method: 'POST' })))

  function changeEmail(event) {
    event.preventDefault()
    const form = event.currentTarget
    if (!challenge) {
      const email = form.elements.email.value.trim()
      if (refuse(form, /^\S+@\S+\.\S+$/.test(email) ? {} : { email: 'Enter an email address, for example name@example.com.' })) return
      run(async () => setChallenge({ ...await workflowRequest('/auth/emails', { method: 'POST', body: { email } }), email }))
      return
    }
    const code = form.elements.code.value.trim()
    if (refuse(form, /^\d{5}$/.test(code) ? {} : { code: CODE_ERROR })) return
    run(async () => {
      const result = await workflowRequest('/auth/verify-code', { method: 'POST', body: { challenge_id: challenge.challenge_id, code } })
      finish('Your email is changed. Codes now go to the new address.', { email: result.email })
    })
  }
  function changePassword(event) {
    event.preventDefault()
    const form = event.currentTarget
    const code = form.elements.code.value.trim(), username = form.elements.username.value.trim(), password = form.elements.password.value
    if (refuse(form, {
      ...(!/^\d{5}$/.test(code) && { code: CODE_ERROR }),
      ...(!/^[A-Za-z0-9._@+-]{3,80}$/.test(username) && { username: 'Use at least 3 letters, numbers or . _ - without spaces.' }),
      ...(password.length < 8 && { password: password ? 'This is too short.' : 'Choose a password.' }),
    })) return
    run(async () => {
      await workflowRequest('/auth/credentials', { method: 'PUT', body: { username, password, confirm_password: password, challenge_id: challenge.challenge_id, code } })
      finish('Your password is changed. Your other devices are signed out.', { username, password_changed_at: new Date().toISOString() })
    })
  }
  const connectGoogle = () => { setNotice(''); run(async () => { await workflowRequest('/auth/link-google', { method: 'POST' }); beginOAuthSignIn() }) }
  const disconnectGoogle = () => run(async () => {
    await workflowRequest('/auth/link-google', { method: 'DELETE' })
    finish('Google is disconnected. Sign in with your password.', { google_linked: false })
  })

  if (!methods) return failure ? <Alert variant="destructive">{failure}</Alert> : <div role="status" aria-label="Loading how you sign in" className="flex flex-col gap-3">{[1, 2, 3].map(row => <Skeleton key={row} className="h-14"/>)}</div>
  const rows = [
    ['Email', methods.email || 'No email address', <Button key="email" variant="outline" aria-label="Change your email" disabled={!methods.email_delivery} onClick={() => open('email')}>Change</Button>],
    ['Password', methods.username ? `Works with your email or your username, ${methods.username}.${changedOn(methods.password_changed_at)}` : 'Not set', <Button key="password" variant="outline" aria-label={methods.username ? 'Change your password' : 'Set a password'} disabled={!methods.email_delivery} onClick={() => open('password')}>{methods.username ? 'Change' : 'Set'}</Button>],
    ['Google', methods.google_linked ? 'Connected' : 'Not connected', methods.google_linked ? <Button key="google" variant="outline" aria-label="Disconnect Google" onClick={() => open('google')}>Disconnect</Button> : <Button key="google" variant="outline" disabled={busy} onClick={connectGoogle}>Connect Google</Button>],
  ]
  const problem = failure && <Alert variant="destructive" className="mt-4">{failure}</Alert>
  const cancel = <Button variant="outline" disabled={busy} onClick={close}>Cancel</Button>
  return <>
    {notice && <Alert variant="success">{notice}</Alert>}
    {!editing && failure && <Alert variant="destructive">{failure}</Alert>}
    {!methods.email_delivery && <Alert variant="warning">VED cannot send email right now, so your email and password cannot be changed here.</Alert>}
    <ul className="m-0 list-none p-0">{rows.map(([name, text, action]) => <li key={name} className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-b border-border py-3.5 first:pt-0">
      <div className="min-w-0 flex-[1_1_220px]"><p className="m-0 font-semibold">{name}</p><p className="m-0 leading-normal wrap-anywhere text-muted-foreground">{text}</p></div>{action}
    </li>)}</ul>

    <Dialog open={editing === 'email'} onOpenChange={value => { if (!value) close() }}><DialogContent>
      <DialogTitle>Change your email</DialogTitle>
      <DialogDescription>{challenge ? `The code went to ${challenge.email}. It works for 5 minutes.` : 'VED sends a code to the new address.'}</DialogDescription>
      {problem}
      <form noValidate onSubmit={changeEmail} className="mt-4">
        {challenge ? <CodeField key="code" autoFocus error={errors.code}/> : <TextField key="email" label="New email" name="email" type="email" autoComplete="email" maxLength={254} error={errors.email}/>}
        <DialogFooter><Button type="submit" disabled={busy}>{busy ? 'Please wait…' : challenge ? 'Confirm the email' : 'Send the code'}</Button>{cancel}</DialogFooter>
      </form>
    </DialogContent></Dialog>

    <Dialog open={editing === 'password'} onOpenChange={value => { if (!value) close() }}><DialogContent>
      <DialogTitle>{methods.username ? 'Change your password' : 'Set a password'}</DialogTitle>
      <DialogDescription>{challenge ? `The code went to ${methods.email}. It works for 5 minutes.` : methods.email ? `VED sends a code to ${methods.email} first, to check that it is you.` : 'Your account has no email address to send a code to. Add your email first.'}</DialogDescription>
      {problem}
      {challenge ? <form noValidate onSubmit={changePassword} className="mt-4 flex flex-col gap-4.5">
        <CodeField autoFocus error={errors.code}/>
        <TextField label="Username" name="username" hint="You can also sign in with this name." autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={80} defaultValue={methods.username || ''} error={errors.username}/>
        <PasswordField label="New password" hint="At least 8 characters." autoComplete="new-password" error={errors.password}/>
        <p className="m-0 text-muted-foreground">Your other devices are signed out.</p>
        <DialogFooter className="mt-1"><Button type="submit" disabled={busy}>{busy ? 'Please wait…' : 'Save the new password'}</Button>{cancel}<Button variant="ghost" className="underline underline-offset-3" disabled={busy} onClick={sendPasswordCode}>Send a new code</Button></DialogFooter>
      </form> : <DialogFooter><Button disabled={busy || !methods.email} onClick={sendPasswordCode}>{busy ? 'Please wait…' : 'Send the code'}</Button>{cancel}</DialogFooter>}
    </DialogContent></Dialog>

    <AlertDialog open={editing === 'google'} onOpenChange={value => { if (!value) close() }}><AlertDialogContent>
      <AlertDialogTitle>Disconnect Google?</AlertDialogTitle>
      <AlertDialogDescription>{methods.username ? 'Your other devices are signed out. Your password still works.' : 'Set a password first, so you can still sign in.'}</AlertDialogDescription>
      {problem}
      <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep Google</AlertDialogCancel><Button variant="destructive" disabled={busy || !methods.username} onClick={disconnectGoogle}>{busy ? 'Please wait…' : 'Disconnect'}</Button></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </>
}
