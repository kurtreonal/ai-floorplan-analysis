// A form beside its list: it slides in from the right, its fields scroll, and Save stays in view.
import * as SheetPrimitive from '@radix-ui/react-dialog'
import { useState } from 'react'
import { focusBack } from '../../lib/focusBack.js'
import { cn } from '../../lib/utils.js'
import { Button } from './button.jsx'
import { ConfirmDialog } from './confirm-dialog.jsx'
import { overlayClass, titleClass } from './dialogClass.js'
import { FieldError } from './field.jsx'
import { Icon } from './icon.jsx'

const marked = form => setTimeout(() => form.querySelector('[aria-invalid="true"]')?.focus())

/** `returnTo` is the id of the button that opened it. With `dirty`, closing asks first. Without `submit` it only
 *  shows something, and `children` bring their own buttons. After a press on Save, the first wrong field gets the keyboard. */
export function SidePanel({ title, description, submit, busy = false, busyText = 'Saving…', dirty = false, error, returnTo, className, onSubmit, onClose, children }) {
  const [leaving, setLeaving] = useState(false)
  const close = () => { if (dirty) setLeaving(true); else onClose() }
  const body = 'flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto overscroll-contain px-7 py-6 phone:px-4.5'
  return <SheetPrimitive.Root open onOpenChange={open => { if (!open && !busy) close() }}>
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className={overlayClass}/>
      <SheetPrimitive.Content data-slot="side-panel" onCloseAutoFocus={focusBack(returnTo)} {...(description ? {} : { 'aria-describedby': undefined })}
        onOpenAutoFocus={event => { const first = event.target.querySelector('form :is(input,select,textarea)'); if (first) { event.preventDefault(); first.focus() } }}
        // Escape first closes the open list of a search field.
        onEscapeKeyDown={event => { if (event.target.getAttribute?.('aria-expanded') === 'true') event.preventDefault() }}
        className={cn('fixed inset-y-0 right-0 z-60 flex w-[min(720px,100vw)] flex-col bg-popover text-base text-popover-foreground shadow-[-16px_0_60px_rgb(0_0_0/.3)] duration-250 ease-settle data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right', className)}>
        <header className="flex items-start gap-4 border-b border-border px-7 pt-6 pb-5 phone:px-4.5">
          <div className="min-w-0 flex-1 wrap-anywhere"><SheetPrimitive.Title className={titleClass}>{title}</SheetPrimitive.Title>
            {description && <SheetPrimitive.Description className="mt-1 mb-0 leading-normal text-muted-foreground">{description}</SheetPrimitive.Description>}</div>
          <SheetPrimitive.Close asChild><Button variant="ghost" size="icon" className="-mt-2 -mr-3" aria-label="Close" disabled={busy}><Icon name="close"/></Button></SheetPrimitive.Close>
        </header>
        {!submit ? <div className={body}>{children}</div> : <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={event => { event.preventDefault(); if (busy) return; onSubmit(event); marked(event.currentTarget) }}>
          <div className={body}>{children}</div>
          <footer className="flex flex-col gap-3 border-t border-border px-7 py-4 phone:px-4.5"><FieldError>{error}</FieldError>
            <div className="flex flex-wrap gap-2.5"><Button type="submit" disabled={busy}>{busy ? busyText : submit}</Button><Button variant="outline" disabled={busy} onClick={close}>Cancel</Button></div></footer>
        </form>}
        {leaving && <ConfirmDialog title="Leave without saving?" description="Your changes here will be lost." confirm="Leave" keep="Keep editing" variant="destructive" onClose={() => setLeaving(false)} onConfirm={onClose}/>}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  </SheetPrimitive.Root>
}

/** One group of fields in a panel. */
export function PanelPart({ title, intro, children }) {
  return <section className="flex flex-col gap-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
    <div><h3 className="m-0 text-[19px] leading-tight font-semibold">{title}</h3>{intro && <p className="mt-1 mb-0 leading-normal text-muted-foreground">{intro}</p>}</div>
    {children}
  </section>
}
