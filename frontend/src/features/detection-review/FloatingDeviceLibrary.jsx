import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { GripVertical, Maximize2, Minus, RotateCcw, X } from 'lucide-react'

export function FloatingDeviceLibrary({ open, anchorRef, onClose, children }) {
  const [container, setContainer] = useState(null)
  const [position, setPosition] = useState({ x: 72, y: 144 })
  const [minimized, setMinimized] = useState(false)
  const panel = useRef(null), drag = useRef(null)
  useEffect(() => {
    const host = anchorRef.current?.closest('.studio-device-workbench')?.querySelector('.demo-preview-workspace')
    if (host) queueMicrotask(() => setContainer(host))
  }, [anchorRef])
  const clamp = useCallback(point => {
    if (!container || !panel.current) return point
    return { x: Math.max(8, Math.min(point.x, container.clientWidth - panel.current.offsetWidth - 8)),
      y: Math.max(8, Math.min(point.y, container.clientHeight - panel.current.offsetHeight - 8)) }
  }, [container])
  useEffect(() => {
    if (!open || !container || !panel.current) return undefined
    const fit = () => setPosition(previous => { const next = clamp(previous); return next.x === previous.x && next.y === previous.y ? previous : next })
    const observer = new ResizeObserver(fit)
    observer.observe(container); observer.observe(panel.current); queueMicrotask(fit)
    return () => observer.disconnect()
  }, [open, container, minimized, clamp])
  function start(event) {
    if (event.button !== 0 || event.target.closest('button')) return
    event.preventDefault(); event.stopPropagation()
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, position }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event) {
    const active = drag.current
    if (!active || active.pointer !== event.pointerId) return
    event.preventDefault(); event.stopPropagation()
    setPosition(clamp({ x: active.position.x + event.clientX - active.x, y: active.position.y + event.clientY - active.y }))
  }
  function finish(event) {
    if (!drag.current || drag.current.pointer !== event.pointerId) return
    drag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  if (!open || !container) return null
  return createPortal(<aside ref={panel} className="floating-device-library" data-minimized={minimized} aria-label="Floating device library"
    style={{ transform: `translate3d(${position.x}px,${position.y}px,0)` }} onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}
    onKeyDown={event => { if ([' ', 'Enter'].includes(event.key) && event.target.closest('button')) event.stopPropagation() }}>
    <header className="floating-device-handle" tabIndex={0} aria-label="Move device library. Drag this header or use arrow keys. Home resets its position."
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={() => { drag.current = null }} onKeyDown={event => {
        const deltas = { ArrowLeft: [-16,0], ArrowRight: [16,0], ArrowUp: [0,-16], ArrowDown: [0,16] }
        if (event.key === 'Home') { event.preventDefault(); event.stopPropagation(); setPosition(clamp({ x:72,y:144 })); return }
        if (!deltas[event.key]) return
        event.preventDefault(); event.stopPropagation()
        setPosition(current => clamp({ x: current.x + deltas[event.key][0], y: current.y + deltas[event.key][1] }))
      }}>
      <GripVertical size={15} aria-hidden="true"/><strong>Devices</strong>
      <div><button type="button" aria-label="Reset device library position" title="Reset position" onClick={() => setPosition(clamp({ x:72,y:144 }))}><RotateCcw size={13} aria-hidden="true"/></button>
        <button type="button" aria-expanded={!minimized} aria-label={minimized ? 'Expand device library' : 'Minimize device library'} onClick={() => setMinimized(current => !current)}>{minimized ? <Maximize2 size={13} aria-hidden="true"/> : <Minus size={15} aria-hidden="true"/>}</button>
        <button type="button" aria-label="Close device library" onClick={onClose}><X size={15} aria-hidden="true"/></button></div>
    </header>
    <div className="floating-device-content" hidden={minimized}>{children}</div>
  </aside>, container)
}
