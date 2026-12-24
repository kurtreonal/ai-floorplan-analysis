// JavaScript adaptation of shadcn/ui Badge (MIT). Status labels, never buttons.
import { cva } from 'class-variance-authority'
import { cn } from '../../lib/utils.js'

const badgeVariants = cva('inline-block w-fit rounded-sm px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap', {
  variants: {
    variant: {
      default: 'bg-accent text-accent-muted',
      success: 'bg-success-soft text-success',
      warning: 'bg-warning-soft text-warning',
      destructive: 'bg-destructive-soft text-destructive',
    },
  },
  defaultVariants: { variant: 'default' },
})

export function Badge({ className, variant, ...props }) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}
