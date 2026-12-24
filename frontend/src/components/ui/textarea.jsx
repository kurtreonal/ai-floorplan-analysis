import { cn } from '../../lib/utils.js'
import { controlClass } from './controlClass.js'

export function Textarea({ className, ...props }) {
  return <textarea data-slot="textarea" className={cn(controlClass, 'min-h-24 py-2.5', className)} {...props} />
}
