// JavaScript adaptation of shadcn/ui Sheet (MIT); Radix owns focus and dismissal.
import * as SheetPrimitive from '@radix-ui/react-dialog'
import { cn } from '../../lib/utils.js'
import { Button } from './button.jsx'
import { overlayClass } from './dialogClass.js'
import { Icon } from './icon.jsx'

export function Sheet(props) { return <SheetPrimitive.Root {...props} /> }
export function SheetTrigger(props) { return <SheetPrimitive.Trigger {...props} /> }
export function SheetTitle(props) { return <SheetPrimitive.Title {...props} /> }
export function SheetDescription(props) { return <SheetPrimitive.Description {...props} /> }
export function SheetContent({ className, children, ...props }) {
  return <SheetPrimitive.Portal>
    <SheetPrimitive.Overlay className={overlayClass} />
    <SheetPrimitive.Content data-slot="sheet" className={cn('fixed inset-y-0 left-0 z-60 flex w-[min(300px,calc(100vw-40px))] flex-col gap-5.5 overflow-y-auto bg-muted px-3.5 pt-5 pb-3.5 text-base text-foreground shadow-[16px_0_60px_rgb(0_0_0/.3)] duration-200 ease-settle data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left', className)} {...props}>
      {children}
      <SheetPrimitive.Close asChild><Button variant="ghost" size="icon" className="absolute top-2.5 right-2.5" aria-label="Close the menu"><Icon name="close" /></Button></SheetPrimitive.Close>
    </SheetPrimitive.Content>
  </SheetPrimitive.Portal>
}
