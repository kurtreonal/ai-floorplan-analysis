// JavaScript adaptation of shadcn/ui Tabs (MIT); Radix owns keys and focus. The line under the
// open tab is anchored to it, so it slides when another tab opens.
import * as TabsPrimitive from '@radix-ui/react-tabs'
import { cn } from '../../lib/utils.js'

export function Tabs(props) { return <TabsPrimitive.Root data-slot="tabs" {...props} /> }
export function TabsList({ className, ...props }) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn('relative flex gap-6.5 overflow-x-auto border-b border-border [anchor-scope:--tab] after:absolute after:right-[anchor(right)] after:bottom-0 after:left-[anchor(left)] after:h-0.75 after:bg-foreground after:transition-[left,right] after:duration-200 after:ease-settle after:[position-anchor:--tab]', className)} {...props} />
}
export function TabsTrigger({ className, ...props }) {
  return <TabsPrimitive.Trigger data-slot="tabs-trigger" className={cn('min-h-12.5 shrink-0 cursor-pointer border-0 bg-transparent p-0 text-base font-semibold text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring disabled:cursor-default disabled:opacity-50 data-[state=active]:text-foreground data-[state=active]:[anchor-name:--tab]', className)} {...props} />
}
export function TabsContent({ className, ...props }) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn('animate-in duration-200 fade-in-0 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring', className)} {...props} />
}
