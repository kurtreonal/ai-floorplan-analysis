// What someone sees while content is on its way. A quick answer shows nothing at all; a slow one
// gets gray shapes in the place of the content, and after four seconds a line that says so.
import { useEffect, useState } from 'react'
import { cn } from '../../lib/utils.js'
import { Skeleton } from './skeleton.jsx'

const SLOW = 4000

function useSlow() {
  const [slow, setSlow] = useState(false)
  useEffect(() => { const timer = setTimeout(() => setSlow(true), SLOW); return () => clearTimeout(timer) }, [])
  return slow
}

const appear = 'animate-in fade-in-0 fill-mode-backwards delay-150 duration-300'

/** A wire that carries a pulse to a lamp, again and again. */
function Wire({ className }) {
  const path = 'M10 28 H44 V10 H84 V28 H118', line = { fill: 'none', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' }
  return <svg data-slot="wire" viewBox="0 0 140 38" aria-hidden="true" className={cn('w-35 shrink-0', className)}>
    <rect x="2" y="20" width="10" height="16" rx="2.5" className="fill-foreground"/>
    <path d={path} {...line} className="stroke-border"/>
    <path d={path} {...line} strokeDasharray="24 400" strokeDashoffset="24" className="animate-pulse-run stroke-primary"/>
    <circle cx="127" cy="28" r="9" className="fill-border"/><circle cx="127" cy="28" r="9" className="animate-lamp fill-primary opacity-15"/>
  </svg>
}

/** The gray shapes of a part of a page. `children` are its own shapes; without them it is a list of
 *  `rows`, or with `plain` a few lines of text. */
export function Loading({ label, rows = 3, plain = false, className, children }) {
  const slow = useSlow()
  return <div role="status" data-slot="loading" className={cn('flex min-w-0 flex-col gap-5', appear, className)}>
    <span className="sr-only">{label}</span>
    {children || Array.from({ length: rows }, (_, row) => plain ? <Skeleton key={row} className={['w-4/5', 'w-3/5', 'w-2/3'][row % 3]}/> : <div key={row} className="flex items-center justify-between gap-6 border-b border-border pb-5"><div className="min-w-0 flex-1"><Skeleton className={['w-3/5', 'w-1/2', 'w-2/3', 'w-2/5'][row % 4]}/><Skeleton className={cn('mt-2.5 h-3.5', ['w-2/5', 'w-1/3', 'w-1/4'][row % 3])}/></div><Skeleton className="h-9 w-28"/></div>)}
    {/* Below the shapes, so that nothing moves when it appears. */}
    {slow && <div className="flex animate-in items-center gap-4 text-foreground duration-250 fade-in-0"><Wire className="w-24"/><span>Still loading. This takes longer than usual.</span></div>}
  </div>
}

/** A whole page that has no shape yet, such as a plan or a 3D view: the wire, and what is opening. */
export function PageLoading({ label, className }) {
  const slow = useSlow()
  return <div role="status" data-slot="loading" className={cn('flex min-h-[60dvh] flex-col items-center justify-center gap-5 p-6 text-center text-base text-foreground', appear, className)}>
    <Wire className="w-45"/><p className="m-0 font-semibold">{label}</p>
    {slow && <p className="m-0 animate-in text-muted-foreground duration-250 fade-in-0">This takes longer than usual. It is still working.</p>}
  </div>
}
