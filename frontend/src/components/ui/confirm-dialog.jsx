// Asks once more before a step that can't be undone.
import { focusBack } from '../../lib/focusBack.js'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from './alert-dialog.jsx'
import { Button } from './button.jsx'
import { FieldError } from './field.jsx'

export function ConfirmDialog({ title, description, confirm, keep = 'Cancel', variant = 'default', busy = false, blocked = false, error, returnTo, onConfirm, onClose, children }) {
  return <AlertDialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <AlertDialogContent onCloseAutoFocus={focusBack(returnTo)}>
      <AlertDialogTitle>{title}</AlertDialogTitle>
      <AlertDialogDescription>{description}</AlertDialogDescription>
      {children && <div className="mt-4">{children}</div>}
      <FieldError className="mt-3">{error}</FieldError>
      <AlertDialogFooter><AlertDialogCancel disabled={busy}>{keep}</AlertDialogCancel><Button variant={variant} disabled={busy || blocked} onClick={onConfirm}>{busy ? 'Working…' : confirm}</Button></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}
