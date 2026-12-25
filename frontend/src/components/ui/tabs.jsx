// JavaScript adaptation of shadcn/ui Tabs (MIT); Radix owns keys and focus. The line under the
// open tab is anchored to it, so it slides when another tab opens. With variant="pill" (on the list
// and its triggers) the open tab is a dark block that slides the same way.
import { useEffect, useRef } from 'react'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import { showCurrent } from '../../lib/showCurrent.js'
import { cn } from '../../lib/utils.js'

const LIST = 'relative [anchor-scope:--tab] after:absolute after:right-[anchor(right)] after:left-[anchor(left)] after:duration-200 after:ease-settle after:[position-anchor:--tab]'
const TRIGGER = 'shrink-0 cursor-pointer border-0 bg-transparent text-base font-semibold transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-ring disabled:cursor-default disabled:opacity-50 data-[state=active]:[anchor-name:--tab]'
const LISTS = {
  line: 'flex gap-6.5 phone:gap-5 overflow-x-auto border-b border-border after:bottom-0 after:h-0.75 after:bg-foreground after:transition-[left,right]',
  pill: 'isolate -m-1 flex gap-1 overflow-x-auto p-1 after:top-[anchor(top)] after:bottom-[anchor(bottom)] after:-z-1 after:rounded-md after:bg-secondary after:transition-[inset]',
}
const TRIGGERS = {
  line: 'min-h-12.5 p-0 text-muted-foreground hover:text-foreground focus-visible:-outline-offset-3 data-[state=active]:text-foreground',
  // A browser that can't slide the block shows it in place.
  pill: 'min-h-12 rounded-md px-4.5 whitespace-nowrap text-foreground hover:bg-accent focus-visible:outline-offset-1 data-[state=active]:bg-secondary data-[state=active]:text-secondary-foreground supports-[anchor-scope:--tab]:data-[state=active]:bg-transparent max-[480px]:px-2.25',
}

export function Tabs(props) { return <TabsPrimitive.Root data-slot="tabs" {...props} /> }
export function TabsList({ className, variant = 'line', ...props }) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn(LIST, LISTS[variant], className)} {...props} />
}
export function TabsTrigger({ className, variant = 'line', ...props }) {
  return <TabsPrimitive.Trigger data-slot="tabs-trigger" className={cn(TRIGGER, TRIGGERS[variant], className)} {...props} />
}
export function TabsContent({ className, ...props }) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn('animate-in duration-200 fade-in-0 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring', className)} {...props} />
}

// Tabs that are pages: each has its own address, so they are links.
export function TabsNav({ label, items, current, className }) {
  const row = useRef(null)
  useEffect(() => showCurrent(row.current), [current])
  return <nav ref={row} aria-label={label} className={cn(LIST, LISTS.line, className)}>
    {items.map(({ id, label: text, href, count }) => <a key={id} data-slot="tabs-link" href={href} aria-current={id === current ? 'page' : undefined} data-state={id === current ? 'active' : 'inactive'} className={cn(TRIGGER, TRIGGERS.line, 'inline-flex items-center gap-2 no-underline')}>{text}{count}</a>)}
  </nav>
}
