import { useEffect, useRef, useState } from 'react'

const COVERED = 700, DONE = 1650 // milliseconds: the bars hide the page, and the last one has left

/**
 * Going to another part of the page: five bars cross the screen with its name, and the page jumps
 * behind them. Returns the click handler for the page and the bars. Adapted from the owner's own site.
 */
export function useSectionWipe(names) {
  const [going, setGoing] = useState(null), timers = useRef([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  function jump(href) {
    const section = document.querySelector(href)
    if (window.location.hash !== href) window.history.pushState(null, '', href)
    section.scrollIntoView({ behavior: 'instant', block: 'start' })
    section.focus({ preventScroll: true }) // so the Tab key goes on from here
  }

  function onClick(event) {
    const href = event.target.closest('a')?.getAttribute('href')
    if (!names[href] || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    timers.current.forEach(clearTimeout)
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { jump(href); return }
    setGoing({ name: names[href], key: Date.now() })
    timers.current = [setTimeout(() => jump(href), COVERED), setTimeout(() => setGoing(null), DONE)]
  }

  const bars = going && <div key={going.key} aria-hidden="true" data-testid="wipe" className="pointer-events-none fixed inset-0 z-50 flex flex-col overflow-hidden">
    {[0, 0.06, 0.12, 0.18, 0.24].map((delay) => <span key={delay} style={{ animationDelay: `${delay}s` }} className="wipe-bar -mb-px flex-1 bg-secondary"/>)}
    <span className="absolute inset-0 grid place-items-center px-6 text-center"><span className="wipe-label font-heading text-[clamp(40px,6vw,88px)] leading-none font-semibold tracking-[-.04em] text-secondary-foreground uppercase">{going.name}<span className="text-primary">.</span></span></span>
  </div>
  return [onClick, bars]
}
