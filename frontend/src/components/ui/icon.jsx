import { cn } from '../../lib/utils.js'
import { ICON_PATHS } from './iconPaths.js'

// Takes the text color around it. Decorative: the button or link carries the name.
export function Icon({ name, className, ...props }) {
  return <svg data-slot="icon" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true" className={cn('size-5 shrink-0', className)} {...props}><path d={ICON_PATHS[name]} /></svg>
}
