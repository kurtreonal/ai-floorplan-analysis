import { cn } from '../../lib/utils.js'
import { controlClass } from './controlClass.js'

export function Input({ className, ...props }) {
  return <input data-slot="input" className={cn(controlClass, 'min-h-11', className)} {...props} />
}
