import { cn } from '../../lib/utils.js'
import { sweepClass } from './sweepClass.js'

// A gray shape in the place of what is loading, with a light that crosses it. With "reduce motion"
// it stays still. Use it inside Loading, which says once what is loading.
export function Skeleton({ className, ...props }) {
  return <span data-slot="skeleton" aria-hidden="true" className={cn(sweepClass, 'block h-4 rounded-md bg-accent', className)} {...props} />
}
