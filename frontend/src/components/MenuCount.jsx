import { cn } from '../lib/utils.js'

/** How many things wait behind a menu item, read out as ", 3 waiting" after its name. Nothing at zero. */
export function MenuCount({ value = 0, active = false }) {
  return value > 0 && <>
    <span className="sr-only">, {value} waiting</span>
    <span aria-hidden="true" className={cn('grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1.75 text-sm leading-none font-semibold animate-in fade-in-0 zoom-in-75 duration-200', active ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground')}>{value > 99 ? '99+' : value}</span>
  </>
}
