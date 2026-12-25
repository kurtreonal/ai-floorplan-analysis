// The floating buttons of the plan editor. They lie on the drawing, so each brings its own paper and shadow.
import { Icon } from '../../../components/ui/icon.jsx'
import { cn } from '../../../lib/utils.js'

export const floating = 'pointer-events-auto border border-border bg-popover text-popover-foreground shadow-[0_2px_12px_rgb(24_39_54/.08)]'
const focus = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'
const press = `cursor-pointer transition-colors duration-150 disabled:cursor-default ${focus}`

export function RoundButton({ icon, label, className, ...props }) {
  return <button type="button" title={label} aria-label={label} className={cn(floating, press, 'grid size-11 shrink-0 place-items-center rounded-full p-0 hover:not-disabled:bg-accent disabled:text-muted-foreground disabled:[&_svg]:opacity-60', className)} {...props}><Icon name={icon}/></button>
}

/** A row of buttons in one rounded box. */
export function Pill({ label, className, ...props }) {
  return <div role="group" aria-label={label} className={cn(floating, 'flex items-center rounded-3xl px-1.25 py-0.75', className)} {...props}/>
}
export function PillButton({ icon, label, className, children, ...props }) {
  return <button type="button" title={label} aria-label={label} className={cn(press, 'flex min-h-9.5 min-w-9.5 items-center justify-center gap-2 rounded-full border-0 bg-transparent px-2.5 font-semibold whitespace-nowrap text-foreground not-aria-pressed:hover:not-disabled:bg-accent aria-pressed:bg-secondary aria-pressed:text-secondary-foreground disabled:opacity-50', className)} {...props}>
    {icon && <Icon name={icon} className="size-4.5"/>}{children}
  </button>
}

/** The box beside the tool bar with what the chosen tool can do. On a phone it opens above the bar. */
export function Flyout({ title, onClose, className, children }) {
  return <section aria-label={title} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }} className={cn(floating, 'absolute top-19.5 left-19.5 z-5 max-h-[calc(100cqh-160px)] w-56 animate-in overflow-auto rounded-xl p-2 shadow-[0_8px_30px_rgb(24_39_54/.13)] duration-150 fade-in-0 @max-[900px]/ed:inset-x-2 @max-[900px]/ed:top-auto @max-[900px]/ed:bottom-19 @max-[900px]/ed:max-h-[60cqh] @max-[900px]/ed:w-auto', className)}>
    <div className="flex items-center justify-between pb-1 pl-2.5"><h2 className="m-0 text-base font-semibold">{title}</h2><PlainClose label={`Close ${title}`} onClick={onClose}/></div>
    {children}
  </section>
}
export function PlainClose({ label, className, ...props }) {
  return <button type="button" title={label} aria-label={label} className={cn(press, 'grid size-10 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-foreground hover:bg-accent', className)} {...props}><Icon name="close"/></button>
}

/** A button that reads as a link, for a short extra beside a text. */
export function LinkButton({ className, ...props }) {
  return <button type="button" className={cn(press, 'min-h-9 rounded-md border-0 bg-transparent px-1.5 text-left font-semibold text-foreground underline underline-offset-3 hover:not-disabled:bg-accent disabled:opacity-50', className)} {...props}/>
}
