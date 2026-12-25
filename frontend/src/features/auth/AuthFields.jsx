import { useId, useState } from 'react'

import { beginOAuthSignIn } from '../../api/auth.js'
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../../components/ui/field.jsx'
import { Input } from '../../components/ui/input.jsx'

export const mainButton = 'min-h-12.5 w-full text-[17px]'
export const textLink = 'font-semibold underline underline-offset-3'
export const quietButton = 'px-0 underline underline-offset-3'

/** A text field with its label, hint and error. `describedBy` points at a message for the whole form. */
export function TextField({ label, optional = false, hint, error, invalid = Boolean(error), describedBy, children, ...props }) {
  const id = useId()
  const described = [hint && `${id}-hint`, error && `${id}-error`, describedBy].filter(Boolean).join(' ')
  const control = { id, 'aria-invalid': invalid || undefined, 'aria-describedby': described || undefined, ...props }
  return <Field>
    <FieldLabel htmlFor={id}>{label}{optional && <span className="font-normal text-muted-foreground"> (optional)</span>}</FieldLabel>
    {children ? children(control) : <Input {...control}/>}
    {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
    <FieldError id={`${id}-error`}>{error}</FieldError>
  </Field>
}

export function PasswordField(props) {
  const [shown, setShown] = useState(false)
  return <TextField name="password" maxLength={256} {...props}>
    {(control) => <div className="relative">
      <Input {...control} type={shown ? 'text' : 'password'} className="pr-20"/>
      <Button variant="ghost" className="absolute inset-y-px right-px min-h-0 px-3.5" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</Button>
    </div>}
  </TextField>
}

/** The five-digit code from an email. */
export function CodeField(props) {
  return <TextField label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={5} className="min-h-15 text-[28px] font-semibold tracking-[.32em] tabular-nums" {...props}/>
}

export function AuthMessage({ id, message, children }) {
  if (!message) return null
  return <Alert variant={message.variant ?? 'destructive'}>
    <AlertTitle id={id}>{message.title}</AlertTitle>
    {message.text && <AlertDescription>{message.text}</AlertDescription>}
    {children}
  </Alert>
}

export function GoogleButton() {
  const [busy, setBusy] = useState(false)
  return <Button variant="outline" className="min-h-12 w-full" disabled={busy} onClick={() => { setBusy(true); beginOAuthSignIn() }}>
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-4.5!"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-2.7-.4-4H24v7.5h12.1c-.2 2-1.6 5-4.5 7l6.6 5.1C42.2 36.5 45 31 45 24.5"/><path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3L31.6 35c-1.9 1.3-4.4 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9.1l-6.8 5.3C8.3 40.9 15.6 46 24 46"/><path fill="#FBBC05" d="M11.5 28.1c-.5-1.4-.7-2.8-.7-4.3s.3-3 .7-4.3l-6.9-5.4A22 22 0 0 0 2.3 23.8c0 3.5.8 6.9 2.3 9.7z"/><path fill="#EA4335" d="M24 10.4c4.1 0 6.9 1.8 8.5 3.3l6.2-6C34.9 4.1 29.9 2 24 2 15.6 2 8.3 6.9 4.7 14.1l6.9 5.4C13.3 14.2 18.2 10.4 24 10.4"/></svg>
    {busy ? 'Opening Google…' : 'Continue with Google'}
  </Button>
}

export function OrDivider() {
  return <div className="flex items-center gap-3.5 text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">or</div>
}
