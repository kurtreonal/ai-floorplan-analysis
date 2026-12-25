import { useEffect, useRef } from 'react'
import { Flyout } from './editor/pills.jsx'
import { wiringTargetLabel } from './wiringTargetLabel.js'

/** Asks what a wire joins when several things lie under its end. */
export function WiringTargetChooser({ choices, presentations, onPreview, onChoose, onCancel }) {
  const first = useRef(null)
  useEffect(() => {
    const previous = document.activeElement
    first.current?.focus()
    return () => { if (previous?.isConnected) previous.focus() }
  }, [])
  return <div role="group" aria-label="Choose connection target" onKeyDown={event => { if (['Escape', 'Enter', ' '].includes(event.key)) event.stopPropagation() }}><Flyout title="Connect it to" onClose={onCancel}>
    {choices.map((target, index) => <button type="button" key={`${target.kind}:${target.symbolId || target.wireId}:${target.terminalId || index}`} ref={index === 0 ? first : null} onFocus={() => onPreview(target)} onMouseEnter={() => onPreview(target)} onClick={() => onChoose(target)}
      className="flex min-h-11 w-full cursor-pointer items-center rounded-lg border-0 bg-transparent px-2.5 py-1 text-left font-medium text-foreground transition-colors duration-150 hover:bg-accent focus-visible:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring">{wiringTargetLabel(target, presentations)}</button>)}
  </Flyout></div>
}
