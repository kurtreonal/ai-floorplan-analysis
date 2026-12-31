import { cn } from '../../../lib/utils.js'
import { floating } from './pills.jsx'

const action = 'min-h-9 shrink-0 cursor-pointer rounded-full border px-4 font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'
export function HintButton({ main = false, ...props }) {
  return <button type="button" className={cn(action, main ? 'border-secondary bg-secondary text-secondary-foreground hover:bg-secondary/85' : 'border-input bg-background text-foreground hover:bg-accent')} {...props}/>
}

/** The bottom of the editor: how the view is set on the left, what to do now in the middle.
 *  A problem goes first, then the step of the tool in use, then what just happened. `note` stays above the buttons.
 *  On a laptop a wide card reaches the middle, so the text keeps to the left of it. On a phone the button of the lists is at the right. */
export function BottomBar({ hint, notice, warning, note, children }) {
  const wrong = notice?.wrong, now = wrong ? notice : hint || warning || notice
  return <div className="pointer-events-none absolute inset-x-3.5 bottom-4 z-4 flex items-end justify-between gap-3 @max-[900px]/ed:bottom-19 @max-[900px]/ed:flex-col-reverse @max-[900px]/ed:items-start @max-[900px]/ed:gap-2 @max-[900px]/ed:in-[:has([data-editor-card])]:hidden @min-[1101px]/ed:@max-[1324px]/ed:in-[:has([data-editor-card].w-92)]:pr-95">
    <div className="flex min-w-0 flex-1 flex-col items-start gap-2 @min-[1101px]/ed:min-w-max">
      {note && <p className={cn(floating, 'm-0 rounded-full px-3.5 py-0.75 text-[15px]')}>{note}</p>}
      <div className="flex flex-wrap items-center gap-2 @max-[480px]/ed:pr-12 @min-[1101px]/ed:flex-nowrap">{children}</div>
    </div>
    {now && <div role={wrong ? 'alert' : 'status'} className={cn(floating, 'flex min-h-11.5 max-w-140 animate-in items-center gap-3 rounded-3xl py-1.25 pr-1.25 pl-4.5 font-medium duration-200 ease-settle fade-in-0 @max-[900px]/ed:max-w-full @max-[900px]/ed:self-center', !now.actions && !now.action && 'pr-4.5', wrong && 'border-destructive bg-destructive-soft', now === warning && 'bg-warning-soft')}>
      <span>{now.text}</span>{now.actions}{now.action && <HintButton onClick={now.action.onClick}>{now.action.label}</HintButton>}
    </div>}
    <span className="flex-1 @max-[1100px]/ed:hidden"/>
  </div>
}
