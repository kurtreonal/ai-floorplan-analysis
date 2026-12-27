import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/** The menu of one device in the 3D view, where the right button was clicked or a finger was held. */
export function DeviceMenu3D({ x, y, name, items, onClose }) {
  const box = useRef(null), close = useRef(onClose), [place, setPlace] = useState({ left: x, top: y })
  useEffect(() => { close.current = onClose }, [onClose])
  useLayoutEffect(() => {
    const menu = box.current, room = menu.parentElement
    // Inside the picture, also when the device is at its edge.
    setPlace({ left: Math.max(8, Math.min(x, room.clientWidth - menu.offsetWidth - 8)), top: Math.max(8, Math.min(y, room.clientHeight - menu.offsetHeight - 8)) })
    menu.querySelector('button')?.focus({ preventScroll: true })
  }, [x, y])
  useEffect(() => {
    const away = event => { if (!box.current?.contains(event.target)) close.current() }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [])
  function keys(event) {
    const buttons = [...box.current.querySelectorAll('button')], at = buttons.indexOf(document.activeElement)
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: buttons.length - 1 }[event.key]
    if (event.key === 'Escape' || event.key === 'Tab') close.current(true)
    else if (next !== undefined) buttons.at(next % buttons.length).focus()
    else return
    event.preventDefault(); event.stopPropagation()
  }
  return <div ref={box} role="menu" aria-label={name} style={place} onKeyDown={keys} onContextMenu={event => event.preventDefault()}
    className="absolute z-20 flex min-w-44 max-w-64 flex-col rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg">
    <p aria-hidden="true" className="m-0 truncate px-2.5 pt-1 pb-1.5 text-[15px] text-muted-foreground">{name}</p>
    {items.map(({ label, onChoose }) => <button key={label} type="button" role="menuitem" onClick={() => { close.current(true); onChoose() }}
      className="min-h-10 cursor-pointer rounded-md border-0 bg-transparent px-2.5 text-left text-base text-inherit hover:bg-accent focus-visible:bg-accent focus-visible:outline-3 focus-visible:outline-ring">{label}</button>)}
  </div>
}
