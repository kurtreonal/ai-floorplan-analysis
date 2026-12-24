// JavaScript adaptation of shadcn/ui Field (MIT). Point the control's aria-describedby at the
// description and the error, and set aria-invalid on it when there is an error.
import { cn } from '../../lib/utils.js'

export function Field({ className, ...props }) {
  return <div data-slot="field" className={cn('flex min-w-0 flex-col gap-1.5', className)} {...props} />
}
export function FieldLabel({ className, ...props }) {
  return <label data-slot="field-label" className={cn('text-[15px] leading-snug font-semibold text-foreground', className)} {...props} />
}
export function FieldDescription({ className, ...props }) {
  return <p data-slot="field-description" className={cn('m-0 text-[15px] leading-normal text-muted-foreground', className)} {...props} />
}
export function FieldError({ className, children, ...props }) {
  return children ? <p data-slot="field-error" role="alert" className={cn('m-0 text-[15px] leading-normal text-destructive', className)} {...props}>{children}</p> : null
}
