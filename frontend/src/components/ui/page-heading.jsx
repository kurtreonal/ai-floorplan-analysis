// The top of every workspace page: its name, one line about it, and its actions.
import { cn } from '../../lib/utils.js'

export function PageHeading({ title, intro, className, children }) {
  return <header className={cn('mb-5.5 flex flex-wrap items-center gap-3', className)}>
    <div className="min-w-0 flex-[1_1_300px]">
      <h1 className="text-[34px] leading-[1.1] font-bold tracking-[-.022em] wrap-anywhere text-foreground">{title}</h1>
      {intro && <p className="mt-1 mb-0 leading-normal text-muted-foreground">{intro}</p>}
    </div>
    {children}
  </header>
}
