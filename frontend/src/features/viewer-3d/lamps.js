// Which lamps of a plan are on. This is only for looking: it is never saved, and it changes no quantity.
import { deviceFamily } from '../detection-review/devicePresentation.js'

const FAMILIES = ['round-light', 'linear-light', 'troffer']
export const isLamp = symbol => Boolean(symbol) && FAMILIES.includes(symbol.presentation?.family || deviceFamily(symbol.classification?.name))

// `all` is for every lamp, `except` holds the ones that were switched on their own. A lamp that is added later follows `all`.
export const LAMPS_OFF = { all: false, except: [] }, LAMPS_ON = { all: true, except: [] }
export const isLit = (lights, id) => Boolean(lights) && lights.all !== lights.except.includes(id)
export const switchLamp = (lights, id) => ({ ...lights, except: lights.except.includes(id) ? lights.except.filter(other => other !== id) : [...lights.except, id] })
/** The night starts with its lamps on, the day with its lamps off. Lamps that were already switched stay as they are. */
export const lampsFor = (lights, night) => !lights.except.length && lights.all !== night ? night ? LAMPS_ON : LAMPS_OFF : lights

/** The lamps that throw real light: the lit ones nearest to `place`. One that has a place keeps it, so the light does not jump. */
export function lampPlaces(places, lamps, place) {
  const far = ({ position }) => Math.hypot(position[0] - place[0], position[1] - place[1], position[2] - place[2])
  const near = new Set([...lamps].sort((one, other) => far(one) - far(other)).slice(0, places.length).map(lamp => lamp.id))
  const next = places.map(id => near.has(id) ? id : null), waiting = [...near].filter(id => !next.includes(id))
  return next.map(id => id ?? waiting.shift() ?? null)
}
