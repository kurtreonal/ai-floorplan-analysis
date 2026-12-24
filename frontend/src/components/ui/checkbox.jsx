import { cn } from '../../lib/utils.js'

const focus = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50'

export function Checkbox({ className, ...props }) {
  return <input data-slot="checkbox" type="checkbox" className={cn('size-5.5 shrink-0 cursor-pointer accent-foreground', focus, className)} {...props} />
}

// A checkbox that reads as "on" or "off" and applies at once.
export function Switch({ className, ...props }) {
  return <input data-slot="switch" type="checkbox" role="switch" className={cn('relative h-5.5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-input transition-colors duration-150 before:absolute before:top-0.75 before:left-0.75 before:size-4 before:rounded-full before:bg-background before:transition-transform before:duration-150 checked:bg-foreground checked:before:translate-x-3.5', focus, className)} {...props} />
}
