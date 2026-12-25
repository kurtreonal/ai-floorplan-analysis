// JavaScript adaptation of shadcn/ui Empty (MIT): what a list shows while it has nothing.
import { cn } from '../../lib/utils.js'

export function Empty({ className, ...props }) {
  return <div data-slot="empty" className={cn('rounded-xl bg-muted px-6.5 py-8.5 text-center text-base', className)} {...props} />
}
export function EmptyTitle({ className, ...props }) { return <p className={cn('m-0 text-[19px] leading-snug font-semibold text-foreground', className)} {...props} /> }
export function EmptyDescription({ className, ...props }) { return <p className={cn('mt-1.5 mb-4 leading-normal text-muted-foreground', className)} {...props} /> }
