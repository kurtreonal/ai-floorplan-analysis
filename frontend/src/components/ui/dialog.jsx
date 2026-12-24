// JavaScript adaptation of shadcn/ui Dialog (MIT); Radix owns focus and dismissal.
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { cn } from '../../lib/utils.js'
import { Button } from './button.jsx'
import { contentClass, descriptionClass, footerClass, overlayClass, titleClass } from './dialogClass.js'
import { Icon } from './icon.jsx'

export function Dialog(props) { return <DialogPrimitive.Root {...props} /> }
export function DialogTrigger(props) { return <DialogPrimitive.Trigger {...props} /> }
export function DialogClose(props) { return <DialogPrimitive.Close {...props} /> }
export function DialogContent({ className, children, ...props }) {
  return <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className={overlayClass} />
    <DialogPrimitive.Content data-slot="dialog" className={cn(contentClass, className)} {...props}>
      {children}
      <DialogPrimitive.Close asChild><Button variant="ghost" size="icon" className="absolute top-3.5 right-3.5" aria-label="Close"><Icon name="close" /></Button></DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
}
export function DialogTitle({ className, ...props }) { return <DialogPrimitive.Title className={cn(titleClass, 'pr-12', className)} {...props} /> }
export function DialogDescription({ className, ...props }) { return <DialogPrimitive.Description className={cn(descriptionClass, className)} {...props} /> }
export function DialogFooter({ className, ...props }) { return <div className={cn(footerClass, className)} {...props} /> }
