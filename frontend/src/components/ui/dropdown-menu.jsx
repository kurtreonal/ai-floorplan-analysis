// JavaScript adaptation of shadcn/ui Dropdown Menu (MIT); Radix owns keys and focus.
import * as MenuPrimitive from '@radix-ui/react-dropdown-menu'
import { cn } from '../../lib/utils.js'

export function DropdownMenu(props) { return <MenuPrimitive.Root {...props} /> }
export function DropdownMenuTrigger(props) { return <MenuPrimitive.Trigger {...props} /> }
export function DropdownMenuContent({ className, sideOffset = 6, ...props }) {
  return <MenuPrimitive.Portal>
    <MenuPrimitive.Content data-slot="dropdown-menu" sideOffset={sideOffset} className={cn('z-60 max-h-(--radix-dropdown-menu-content-available-height) min-w-56 origin-(--radix-dropdown-menu-content-transform-origin) overflow-y-auto rounded-lg border border-border bg-popover p-1.5 text-base text-popover-foreground shadow-[0_12px_32px_rgb(21_21_21/.18)] duration-150 ease-settle data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-98', className)} {...props} />
  </MenuPrimitive.Portal>
}
export function DropdownMenuItem({ className, variant, ...props }) {
  return <MenuPrimitive.Item data-slot="dropdown-menu-item" className={cn('flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 no-underline outline-none select-none data-highlighted:bg-accent data-disabled:cursor-default data-disabled:opacity-50', variant === 'destructive' ? 'text-destructive' : 'text-popover-foreground', className)} {...props} />
}
// Turns something on or off; the menu stays open so the change can be seen.
export function DropdownMenuCheckboxItem({ className, children, onSelect, ...props }) {
  return <MenuPrimitive.CheckboxItem data-slot="dropdown-menu-checkbox-item" className={cn('group flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-popover-foreground outline-none select-none data-highlighted:bg-accent data-disabled:cursor-default data-disabled:opacity-50', className)} onSelect={event => { event.preventDefault(); onSelect?.(event) }} {...props}>
    {children}
    <span aria-hidden="true" className="relative ml-auto h-5.5 w-9 shrink-0 rounded-full bg-input transition-colors duration-150 before:absolute before:top-0.75 before:left-0.75 before:size-4 before:rounded-full before:bg-background before:transition-transform before:duration-150 group-data-[state=checked]:bg-primary group-data-[state=checked]:before:translate-x-3.5 group-data-[state=checked]:before:bg-primary-foreground" />
  </MenuPrimitive.CheckboxItem>
}
export function DropdownMenuLabel({ className, ...props }) {
  return <MenuPrimitive.Label className={cn('px-3 py-1.5 text-sm text-muted-foreground', className)} {...props} />
}
export function DropdownMenuSeparator({ className, ...props }) {
  return <MenuPrimitive.Separator className={cn('my-1.5 h-px bg-border', className)} {...props} />
}
