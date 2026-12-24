// shadcn/ui composition pattern (MIT) in VED's theme colors.
import { Slot } from '@radix-ui/react-slot'
import { cva } from 'class-variance-authority'
import { cn } from '../../lib/utils.js'

const buttonVariants = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent text-center leading-tight font-semibold no-underline transition-[color,background-color,border-color,transform] duration-150 active:not-disabled:scale-[.98] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-default aria-disabled:opacity-50 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary-hover',
        outline: 'border-input bg-background text-foreground hover:bg-accent',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary-hover',
        ghost: 'text-foreground hover:bg-accent',
        destructive: 'border-destructive bg-background text-destructive hover:bg-destructive-soft',
      },
      size: {
        default: 'min-h-11 px-4.5 py-2 text-base [&_svg]:size-5',
        sm: 'min-h-9 px-3 py-1.5 text-sm [&_svg]:size-4',
        icon: 'size-11 [&_svg]:size-5',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

/** While its form is being sent, a button takes `aria-disabled` instead of `disabled`, so the keyboard keeps its place.
 *  The form itself must ignore a second press. */
export function Button({ className, variant = 'default', size, asChild = false, type, ...props }) {
  const Component = asChild ? Slot : 'button'
  return <Component data-slot="button" data-variant={variant} type={asChild ? type : type ?? 'button'} className={cn(buttonVariants({ variant, size, className }))} {...props} />
}
