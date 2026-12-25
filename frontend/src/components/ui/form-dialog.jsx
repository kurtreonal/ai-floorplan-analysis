// A dialog with one form: its fields, what went wrong, and Save beside Cancel.
import { focusBack } from '../../lib/focusBack.js'
import { Button } from './button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from './dialog.jsx'
import { FieldError } from './field.jsx'

/** `keep` names the button that leaves everything as it is. `returnTo` is the id of the button that opened it, when that button sits in a menu that has closed. */
export function FormDialog({ title, description, submit, keep = 'Cancel', busy = false, blocked = false, error, returnTo, className, onSubmit, onClose, children }) {
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogContent className={className} onCloseAutoFocus={focusBack(returnTo)} {...(description ? {} : { 'aria-describedby': undefined })}>
      <DialogTitle>{title}</DialogTitle>
      {description && <DialogDescription>{description}</DialogDescription>}
      <form className="mt-4 flex flex-col gap-4.5" onSubmit={event => { event.preventDefault(); if (!busy) onSubmit(event) }}>
        {children}
        <FieldError>{error}</FieldError>
        <DialogFooter className="mt-1"><Button type="submit" disabled={busy || blocked}>{busy ? 'Saving…' : submit}</Button><Button variant="outline" disabled={busy} onClick={onClose}>{keep}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
