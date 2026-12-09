import { useEffect, useId, useRef, useState } from 'react'
import './passwordFields.css'

export function PasswordFields({ passwordLabel = 'Password', confirmLabel = 'Confirm password', confirmName = 'confirm_password', required = true, disabled = false, passwordHelp = 'Use at least 15 characters.', confirmHelp, labelClassName = '' }) {
  const password = useRef(null), confirmation = useRef(null)
  const touched = useRef(false)
  const [match, setMatch] = useState(null)
  const helpId = useId()
  function validate() {
    const first = password.current?.value || '', second = confirmation.current?.value || ''
    const state = second ? first === second ? 'match' : 'mismatch' : touched.current && first ? 'mismatch' : null
    confirmation.current?.setCustomValidity(first !== second ? 'Enter the same password in both fields.' : '')
    setMatch(state)
  }
  useEffect(() => {
    const form = password.current?.form
    const reset = () => { touched.current = false; confirmation.current?.setCustomValidity(''); setMatch(null) }
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [])
  return <>
    <label className={labelClassName}>{passwordLabel}<input ref={password} name="password" type="password" aria-label={passwordLabel} aria-describedby={passwordHelp ? `${helpId}-password` : undefined} autoComplete="new-password" required={required} minLength={15} maxLength={256} disabled={disabled} onChange={validate} onBlur={validate}/>{passwordHelp && <small id={`${helpId}-password`}>{passwordHelp}</small>}</label>
    <label className={`password-confirm-field ${labelClassName}`}>{confirmLabel}<input ref={confirmation} name={confirmName} type="password" aria-label={confirmLabel} autoComplete="new-password" required={required} minLength={15} maxLength={256} disabled={disabled} onChange={() => { touched.current = true; validate() }} onBlur={() => { touched.current = true; validate() }} aria-invalid={match === 'mismatch' || undefined} aria-describedby={helpId}/>
      <small id={helpId} className="password-match-feedback" data-match={match || 'empty'} role="status" aria-live="polite">{match === 'mismatch' ? 'Passwords do not match. Enter the same password in both fields.' : match === 'match' ? 'Passwords match.' : confirmHelp || 'Re-enter the password above.'}</small>
    </label>
  </>
}
