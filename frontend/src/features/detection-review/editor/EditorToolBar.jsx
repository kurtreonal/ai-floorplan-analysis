import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { Icon } from '../../../components/ui/icon.jsx'
import { cn } from '../../../lib/utils.js'
import { KindPicture } from './KindPicture.jsx'
import { PIPE_COLORS } from '../../routing/pipes.js'
import { WIRING_COLORS } from '../wiringAppearance.js'
import { PLACES } from './editorWords.js'
import { LAYOUT_NAMES } from '../../projects/projectIntake.js'
import { floating, Flyout } from './pills.jsx'
import { LAMPS_OFF, LAMPS_ON } from '../../viewer-3d/lamps.js'

const TOOLS = [
  { id: 'select', label: 'Select', icon: 'select' },
  { id: 'draw', label: 'Draw a wall', icon: 'edit' },
  { id: 'opening', label: 'Add a door or window', icon: 'door', flat: true },
  { id: 'place-device', label: 'Add a device', icon: 'device' },
  { id: 'wire', label: 'Draw a wire', icon: 'cable' },
  { id: 'room', label: 'Draw a room', icon: 'room', flat: true },
  { id: 'furniture', label: 'Add furniture', icon: 'chair' },
  { id: 'ruler', label: 'Measure', icon: 'measure', flat: true, look: true },
]
const bar = `group/tool relative grid size-10.5 cursor-pointer @max-[480px]/ed:size-10 @max-[380px]/ed:size-9 place-items-center rounded-lg border-0 bg-transparent p-0 text-[#365267] transition-colors duration-150 hover:not-disabled:bg-accent aria-pressed:bg-[#f3efe4] aria-pressed:text-[#c94e28] aria-expanded:bg-[#f3efe4] aria-expanded:text-[#c94e28] focus-visible:outline-3 focus-visible:outline-ring disabled:cursor-default disabled:opacity-45`

function BarButton({ icon, label, ...props }) {
  return <button type="button" aria-label={label} className={bar} {...props}>
    <Icon name={icon}/>
    <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-[calc(100%+12px)] z-3 -translate-y-1/2 rounded-md bg-secondary px-2.5 py-1.25 text-sm font-medium whitespace-nowrap text-secondary-foreground opacity-0 transition-opacity duration-150 group-hover/tool:opacity-100 group-focus-visible/tool:opacity-100 group-aria-expanded/tool:hidden @max-[900px]/ed:hidden">{label}</span>
  </button>
}

/** The tools for drawing. Someone who may only look gets the tools that change nothing. */
export function EditorToolBar({ view, tool, onTool, layersOpen, onLayers, canEdit, disabled }) {
  return <nav aria-label="Drawing tools" className={cn(floating, 'absolute top-19.5 left-3.5 z-5 flex flex-col gap-0.5 rounded-xl p-1.25 @max-[900px]/ed:top-auto @max-[900px]/ed:bottom-2.5 @max-[900px]/ed:left-1/2 @max-[900px]/ed:-translate-x-1/2 @max-[900px]/ed:flex-row @max-[480px]/ed:left-2 @max-[480px]/ed:translate-x-0')}>
    {TOOLS.filter(item => (canEdit || item.id === 'select' || item.look) && !(item.flat && view === '3d')).map(({ id, label, icon }) => <BarButton key={id} icon={icon} label={label} aria-pressed={tool === id} disabled={disabled && tool !== id} onClick={() => onTool(id)}/>)}
    <span aria-hidden="true" className="mx-1.75 my-1 h-px shrink-0 bg-border @max-[900px]/ed:mx-0.75 @max-[900px]/ed:my-1.75 @max-[900px]/ed:h-auto @max-[900px]/ed:w-px"/>
    <BarButton icon="layers" label="Layers" aria-haspopup="true" aria-expanded={layersOpen} onClick={onLayers}/>
  </nav>
}

const row = 'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-1 text-left font-medium text-foreground transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-[#f3efe4] aria-pressed:text-[#a63c1a]'

function KindRow({ item, chosen, onChoose }) {
  return <button type="button" className={row} aria-pressed={chosen} onClick={() => onChoose(item)}>
    <KindPicture legendId={item.id}/><span className="min-w-0"><span className="line-clamp-2" title={item.displayName}>{item.displayName}</span>
      {item.layout && <span className="block text-[15px] font-normal text-muted-foreground">Needs {LAYOUT_NAMES[item.layout]}</span>}</span>
  </button>
}
/** The types of device used most, one click away; the rest is behind the last row. A type with a `layout` needs the plan to show that too. */
export function DeviceFlyout({ kinds, value, onChoose, onFind, onSuggest, onClose }) {
  return <Flyout title="Devices" onClose={onClose} className="w-72">
    {kinds.map(item => <KindRow key={item.id} item={item} chosen={String(item.id) === String(value)} onChoose={onChoose}/>)}
    <button type="button" id="find-device" className={cn(row, kinds.length && 'mt-1 rounded-t-none border-t border-border')} onClick={onFind}>Find another device</button>
    <button type="button" className={row} onClick={onSuggest}>Suggest devices for the rooms</button>
  </Flyout>
}

/** Which of the two the next click on a wall adds, and how wide it will be. */
export function OpeningFlyout({ kind, sizes, onKind, onClose }) {
  return <Flyout title="Door or window" onClose={onClose}>
    {[['door', 'Door', sizes.door_width_meters], ['window', 'Window', sizes.window_width_meters]].map(([id, label, width]) => <button key={id} type="button" className={row} aria-pressed={kind === id} onClick={() => onKind(id)}>
      <Icon name={id}/>{label}<span className="ml-auto text-[15px] font-normal text-muted-foreground">{width} m wide</span></button>)}
    <p className="m-0 px-2.5 py-1.5 text-[15px] text-muted-foreground">These are the usual sizes. Change one after you add it.</p>
  </Flyout>
}

export function PlaceOptions({ unknown = 'Not chosen yet' }) {
  return <><option value="unknown">{unknown}</option>{PLACES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</>
}
export function WireFlyout({ place, onPlace, onClose }) {
  return <Flyout title="Wire" onClose={onClose}>
    <div className="px-2.5 pb-2.5"><label htmlFor="new-wire-place" className="mb-1.5 block text-[15px] font-semibold">Runs along</label>
      <NativeSelect id="new-wire-place" value={place} onChange={event => onPlace(event.target.value)}><PlaceOptions/></NativeSelect></div>
  </Flyout>
}

const LAYERS = [['source', 'Original drawing'], ['walls', 'Walls'], ['openings', 'Doors and windows'], ['rooms', 'Room names and sizes', null, 'Room names'], ['symbols', 'Devices'], ['names', 'Device names', '2d'], ['wirings', 'Wiring'], ['furniture', 'Furniture'], ['dimensions', 'Measurements', '2d']]
const SOLID = [['fullWalls', 'Full height walls'], ['clearWalls', 'See through the walls'], ['roof', 'Roof'], ['furniture', 'Sample furniture']]
const check = 'flex min-h-10.5 cursor-pointer items-center gap-3 rounded-md px-2.5 hover:bg-accent'
const box = 'm-0 size-5 shrink-0 accent-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'
function WireKey({ color, dash, children }) {
  return <p className="m-0 flex items-center gap-2.5 px-2.5 py-0.75 text-[15px]"><svg width="30" height="6" aria-hidden="true" className="shrink-0"><path d="M1 3H29" stroke={color} strokeWidth="3" strokeDasharray={dash}/></svg>{children}</p>
}
/** What the plan shows. `solid` holds the choices of the 3D view. */
export function LayersFlyout({ view, layers, onLayers, solid, onSolid, strength, onStrength, onClose }) {
  const flat = view === '2d', colors = flat ? WIRING_COLORS : PIPE_COLORS
  return <Flyout title="Layers" onClose={onClose} className="w-60">
    {LAYERS.filter(([id, , only]) => flat || !only && id !== 'source').map(([id, label, , solidLabel]) => <label key={id} className={check}><input type="checkbox" className={box} checked={Boolean(layers[id])} onChange={event => onLayers({ ...layers, [id]: event.target.checked })}/>{!flat && solidLabel || label}</label>)}
    {!flat && SOLID.map(([id, label]) => <label key={id} className={check}><input type="checkbox" className={box} checked={Boolean(solid[id])} onChange={event => onSolid({ ...solid, [id]: event.target.checked })}/>{label}</label>)}
    {!flat && <label className={check}><input type="checkbox" className={box} checked={solid.lights.all && !solid.lights.except.length} onChange={event => onSolid({ ...solid, lights: event.target.checked ? LAMPS_ON : LAMPS_OFF })}/>All lights</label>}
    {flat && <div className="px-2.5 pt-2 pb-1.5"><label htmlFor="drawing-strength" className="text-[15px] text-muted-foreground">Strength of the original drawing</label>
      <input id="drawing-strength" type="range" min="10" max="100" step="5" value={Math.round(strength * 100)} onChange={event => onStrength(Number(event.target.value) / 100)} className="mt-1 block w-full accent-foreground"/></div>}
    <div className="mt-1.5 border-t border-border pt-2 pb-1">
      <h3 className="m-0 px-2.5 pb-0.5 text-[15px] font-semibold">Wire colors</h3>
      <WireKey color={colors.ceiling}>Along the ceiling</WireKey>
      {!flat && <WireKey color={colors.wall}>Down a wall</WireKey>}
      <WireKey color={colors.underground} dash="8 5">Under the floor</WireKey>
      <WireKey color={colors.unresolved} dash="2 5">Suggested</WireKey>
      <WireKey color={colors.connected}>Selected device’s route</WireKey>
      <WireKey color={colors.selected}>Selected wire</WireKey>
    </div>
  </Flyout>
}
