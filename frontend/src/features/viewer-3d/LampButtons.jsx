import { useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { roomAt } from '../detection-review/deviceScores.js'
import { isLit } from './lamps.js'

/** The lamps of the plan as buttons, for the keyboard and for screen readers; a mouse or a finger uses the lamps in the
 *  picture. Together they are one stop of the Tab key, and the arrow keys go from lamp to lamp. */
export function LampButtons({ lamps, rooms, lights, onSwitch, onLook }) {
  const box = useRef(null), [at, setAt] = useState(0), now = Math.min(at, lamps.length - 1)
  const names = useMemo(() => {
    const seen = new Map()
    const list = lamps.map(({ position, presentation, classification }) => [presentation?.label || classification?.name || 'Light', roomAt({ x: position[0], y: position[2] }, rooms)].filter(Boolean).join(', '))
    return list.map(name => { const count = (seen.get(name) ?? 0) + 1; seen.set(name, count); return list.filter(other => other === name).length > 1 ? `${name}, ${count}` : name })
  }, [lamps, rooms])
  function keys(event) {
    const next = { ArrowRight: now + 1, ArrowDown: now + 1, ArrowLeft: now - 1, ArrowUp: now - 1, Home: 0, End: lamps.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault(); event.stopPropagation()
    const index = (next + lamps.length) % lamps.length
    setAt(index); box.current.querySelectorAll('button')[index].focus({ preventScroll: true })
  }
  return <div ref={box} role="group" aria-label="Lights on the plan" className="sr-only" onKeyDown={keys}>
    {lamps.map(({ id }, index) => <button key={id} type="button" tabIndex={index === now ? 0 : -1} aria-pressed={isLit(lights, id)} onClick={() => onSwitch(id)}
      onFocus={() => { setAt(index); onLook(id) }} onBlur={() => onLook(null)}>{names[index]}</button>)}
  </div>
}

/** Says where on the picture the lamp is that the keyboard is at, for the ring around it. */
export function LampMark({ position, onPlace }) {
  const place = useMemo(() => new Vector3(), []), { size } = useThree()
  useFrame(({ camera }) => {
    place.set(...position).project(camera)
    onPlace((place.x + 1) / 2 * size.width, (1 - place.y) / 2 * size.height)
  })
  return null
}
