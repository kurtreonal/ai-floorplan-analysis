// What the visitor has done to the sample plan. The demo and "What you receive" read the same state.
import { DEVICES, wiringLength } from './house.js'

export const STEPS = [['plan', 'Plan'], ['devices', 'Devices'], ['check', 'Check'], ['wiring', 'Wiring'], ['view3d', '3D view']]
export const NAMES = { outlet: 'Outlet', switch: 'Switch', light: 'Light', panel: 'Panel' }
export const withArticle = (kind) => `${kind === 'outlet' ? 'an' : 'a'} ${kind}`
const SURE_ENOUGH = 60 // in percent; below this the designer is asked

// kinds: the devices the visitor changed, or null when removed. checked: the ones answered.
export const START = { step: 'devices', picked: 'o7', kinds: {}, checked: {}, history: [] }

const kindOf = (state, device) => (device.id in state.kinds ? state.kinds[device.id] : device.kind)
const toCheck = (checked) => DEVICES.filter((device) => device.sure < SURE_ENOUGH && !checked[device.id])

export function change(state, action) {
  switch (action.type) {
    case 'step': return { ...state, step: action.step }
    case 'next': return { ...state, step: STEPS[STEPS.findIndex(([id]) => id === state.step) + 1][0], picked: toCheck(state.checked)[0]?.id ?? state.picked }
    case 'pick': return { ...state, step: 'check', picked: action.id }
    case 'answer': { // kind: what it really is, or null to remove it
      const device = DEVICES.find(({ id }) => id === state.picked), before = kindOf(state, device), checked = { ...state.checked, [device.id]: true }
      const said = `${NAMES[before]} ${action.kind === null ? 'removed' : action.kind === before ? 'confirmed' : `changed to ${withArticle(action.kind)}`}.`
      return { ...state, checked, kinds: { ...state.kinds, [device.id]: action.kind }, picked: toCheck(checked)[0]?.id ?? device.id, history: [...state.history, { picked: state.picked, kinds: state.kinds, checked: state.checked, said }] }
    }
    case 'undo': { const { picked, kinds, checked } = state.history.at(-1); return { ...state, picked, kinds, checked, history: state.history.slice(0, -1) } }
    case 'restart': return START
    default: throw new Error(`Unknown action: ${action.type}`)
  }
}

export function read(state) {
  const devices = DEVICES.map((device) => ({ ...device, kind: kindOf(state, device) })).filter((device) => device.kind)
  const counts = { outlet: 0, switch: 0, light: 0, panel: 0 }
  for (const device of devices) counts[device.kind] += 1
  const picked = DEVICES.find(({ id }) => id === state.picked)
  return {
    devices, counts, meters: wiringLength(devices).toFixed(1), unsure: toCheck(state.checked),
    picked: { ...picked, found: picked.kind, kind: kindOf(state, picked), checked: Boolean(state.checked[picked.id]) },
    said: state.history.at(-1)?.said,
  }
}
