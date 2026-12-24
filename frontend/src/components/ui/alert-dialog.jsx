// JavaScript adaptation of shadcn/ui Alert Dialog (MIT). For a step that can't be undone: it
// opens on the safe button, and a click outside doesn't close it.
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { cn } from '../../lib/utils.js'
import { Button } from './button.jsx'
import { contentClass, descriptionClass, footerClass, overlayClass, titleClass } from './dialogClass.js'

export function AlertDialog(props) { return <AlertDialogPrimitive.Root {...props} /> }
export function AlertDialogTrigger(props) { return <AlertDialogPrimitive.Trigger {...props} /> }
export function AlertDialogContent({ className, ...props }) {
  return <AlertDialogPrimitive.Portal>
    <AlertDialogPrimitive.Overlay className={overlayClass} />
    <AlertDialogPrimitive.Content data-slot="alert-dialog" className={cn(contentClass, className)} {...props} />
  </AlertDialogPrimitive.Portal>
}
export function AlertDialogTitle({ className, ...props }) { return <AlertDialogPrimitive.Title className={cn(titleClass, className)} {...props} /> }
export function AlertDialogDescription({ className, ...props }) { return <AlertDialogPrimitive.Description className={cn(descriptionClass, className)} {...props} /> }
export function AlertDialogFooter({ className, ...props }) { return <div className={cn(footerClass, className)} {...props} /> }
export function AlertDialogCancel({ variant = 'outline', ...props }) { return <AlertDialogPrimitive.Cancel asChild><Button variant={variant} {...props} /></AlertDialogPrimitive.Cancel> }
export function AlertDialogAction({ variant = 'default', ...props }) { return <AlertDialogPrimitive.Action asChild><Button variant={variant} {...props} /></AlertDialogPrimitive.Action> }
