// The top of every workspace page: its name, one line about it, and its actions.
import { createContext, useContext } from 'react'
import { createPortal } from 'react-dom'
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

/** The place in a heading where a tab puts its own buttons: <HeadingPlace value={element}>. */
const Place = createContext(undefined)
export function HeadingPlace(props) { return <Place.Provider {...props}/> }
/** Shows its buttons in the heading of the page around it, or here when there is none. */
export function HeadingActions({ children }) {
  const place = useContext(Place)
  return place === undefined ? children : place && createPortal(children, place)
}
