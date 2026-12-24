import { cn } from '../../lib/utils.js'

// A still gray shape in the place of what is loading. Say "Loading…" once for the whole page.
export function Skeleton({ className, ...props }) {
  return <span data-slot="skeleton" aria-hidden="true" className={cn('block h-4 rounded-md bg-accent', className)} {...props} />
}
