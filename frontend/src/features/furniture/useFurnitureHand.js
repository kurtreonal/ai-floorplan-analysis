import { useEffect, useEffectEvent, useState } from 'react'
import { follow, pickUp, turnHand } from './placing.js'

/** The piece of furniture that goes along with the pointer: a new one, or one from the plan that is moved.
 *  `around` is where it can go: the walls, the other furniture, the scale and how far a wall pulls. In 3D a wall pulls
 *  from further away where the plan looks smaller, so there each point comes with its own `reach`. */
export function useFurnitureHand(piece, around) {
  const [hand, setHand] = useState(null), now = piece && hand?.piece === piece ? hand : null // Another piece starts again.
  const step = (current, change, point = current?.point, reach = current?.reach ?? around.reach) => {
    const held = change(current?.piece === piece ? current : pickUp(piece, around.walls, around.scale))
    return { ...point ? follow(held, point, { ...around, reach }) : held, piece, point, reach }
  }
  return {
    hand: now,
    /** The piece as it would stand at a point. */
    at: (point, reach) => step(now, held => held, point, reach),
    moveTo(point, reach) { if (piece) setHand(current => step(current, held => held, point, reach)) },
    turn(by) { if (piece) setHand(current => step(current?.piece === piece ? current : null, held => turnHand(held, by))) },
  }
}

/** R turns a piece a quarter to the right, and Shift + R to the left. */
export function useTurnKey(active, onTurn) {
  const press = useEffectEvent(event => {
    if (event.key.toLowerCase() !== 'r' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
    if (event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"]')) return
    if (onTurn(event.shiftKey ? -90 : 90)) event.preventDefault()
  })
  useEffect(() => {
    if (!active) return
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [active])
}
