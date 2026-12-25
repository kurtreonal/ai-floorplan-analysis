import { cn } from '../../lib/utils.js'
import { controlClass } from './controlClass.js'
import { Icon } from './icon.jsx'

// The browser's own list, so phones show their usual picker.
export function NativeSelect({ className, ...props }) {
  return <div data-slot="native-select-wrapper" className="relative w-full">
    <select data-slot="native-select" className={cn(controlClass, 'min-h-11 cursor-pointer appearance-none pr-10', className)} {...props} />
    <Icon name="down" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-foreground" />
  </div>
}
