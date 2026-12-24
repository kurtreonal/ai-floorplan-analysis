// JavaScript adaptation of shadcn/ui Alert (MIT).
import { cva } from 'class-variance-authority'
import { cn } from '../../lib/utils.js'
import { Icon } from './icon.jsx'

const alertVariants = cva('flex w-full gap-3 rounded-lg px-4 py-3.5 text-base text-foreground animate-in fade-in-0 duration-200', {
  variants: {
    variant: {
      default: 'bg-accent [&>svg]:text-foreground',
      success: 'bg-success-soft [&>svg]:text-success',
      warning: 'bg-warning-soft [&>svg]:text-warning',
      destructive: 'bg-destructive-soft [&>svg]:text-destructive',
    },
  },
  defaultVariants: { variant: 'default' },
})
const icons = { default: 'mail', success: 'check', warning: 'alert', destructive: 'alert' }

// Only a problem interrupts a screen reader; the rest waits its turn.
export function Alert({ className, variant = 'default', icon = icons[variant], children, ...props }) {
  return <div data-slot="alert" role={variant === 'destructive' ? 'alert' : 'status'} className={cn(alertVariants({ variant }), className)} {...props}>
    <Icon name={icon} className="mt-0.5" /><div className="min-w-0 flex-1">{children}</div>
  </div>
}
export function AlertTitle({ className, ...props }) {
  return <p data-slot="alert-title" className={cn('m-0 font-semibold', className)} {...props} />
}
export function AlertDescription({ className, ...props }) {
  return <div data-slot="alert-description" className={cn('leading-normal', className)} {...props} />
}
