import { useId, useMemo } from 'react'
import { Badge } from '../../../components/ui/badge.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { openingWidth } from '../../../geometry/openings.js'
import { compareLabels } from '../../../utils/listOrder.js'
import { furniturePiece } from '../../furniture/catalog.js'
import { FurnitureSymbol } from '../../furniture/FurnitureSymbol.jsx'
import { count } from '../../admin/catalogWords.js'
import { acceptRoutes, confirmPanels, isHomerun } from '../homerunRoutes.js'
import { roomAt } from '../deviceScores.js'
import { roomMeasurementLabels, roomMeasurements } from '../roomMeasurements.js'
import { duplicateSourceTraces } from '../traceRepairs.js'
import { wallLength } from '../wallDrawing.js'
import { formatWallMeasure } from '../wallMeasurements.js'
import { applyWireEdits } from '../wireJunctions.js'
import { wirePlanMeasure } from '../wireLength.js'
import { isSelected, listOf } from '../workspaceSelection.js'
import { isSuggestion } from '../openingSuggestions.js'
import { Note, SmallButton } from './CardParts.jsx'
import { LISTS } from './editorWords.js'
import { KindPicture } from './KindPicture.jsx'
import { betweenDevices, deviceNote, live, namedDevices, otherFloorName, wiringProblems } from './planTodo.js'

const FAMILY = { outlet: 'Outlets', switch: 'Switches', troffer: 'Lights', 'linear-light': 'Lights', 'round-light': 'Lights', panel: 'Panels', 'pull-station': 'Fire alarm', detector: 'Fire alarm', alarm: 'Fire alarm', annotation: 'Marks on the drawing' }
const GROUPS = ['Suggested', 'Outlets', 'Switches', 'Lights', 'Panels', 'Fire alarm', 'Other devices', 'Marks on the drawing']
const NONE = []
const plain = text => String(text ?? '').normalize('NFKC').toLowerCase()

/** What the open list shows: rows in groups. Only the devices have more than one group. */
function listRows({ kind, draft, otherFloors, presentations, scores, toCheck, scale, unit }) {
  if (kind === 'symbol') {
    const names = namedDevices({ draft, presentations }), asked = new Set(toCheck.map(symbol => symbol.id))
    const suggested = (draft.proposals || []).map(({ id, center }) => ({ id, kind: 'proposal', group: 'Suggested', picture: presentations[id].legendId, title: presentations[id].name, place: roomAt(center, draft.rooms) }))
    return [...suggested, ...draft.symbols.filter(live).map(symbol => ({ id: symbol.id, group: FAMILY[presentations[symbol.id].family] || 'Other devices', picture: presentations[symbol.id].legendId, title: names[symbol.id].name, place: names[symbol.id].room, waits: asked.has(symbol.id), note: asked.has(symbol.id) && !(symbol.id in scores) ? 'No type' : deviceNote(symbol, scores) }))]
  }
  if (kind === 'wiring') {
    const names = namedDevices({ draft, presentations }), waiting = Object.fromEntries(wiringProblems({ draft, presentations }).flatMap(({ key, items }) => key === 'unwired' ? [] : items.map(({ id, wire }) => [wire || id, key === 'loose' ? 'Loose end' : key === 'guess' ? 'Our guess' : 'Suggested'])))
    const marks = new Set(draft.symbols.filter(symbol => isHomerun(symbol, presentations)).map(symbol => symbol.id))
    return draft.wirings.filter(live).map((wire, index) => {
      const homerun = wire.origin === 'generated' && ['device', 'other_floor'].includes(wire.target_kind) && marks.has(wire.source_device_id)
      const beyond = wire.target_kind === 'other_floor' && { name: otherFloorName(otherFloors.find(part => part.mark_id === wire.source_device_id)) }
      const ends = (homerun ? [wire.source_device_id, !beyond && wire.target_id] : [0, wire.points.length - 1].map(point => wire.device_attachments?.find(contact => contact.point_index === point)?.symbol_id)).map(symbol => names[symbol]).concat(beyond || []).filter(Boolean)
      return { id: wire.id, title: `Wire ${index + 1}`, place: betweenDevices(ends) || (wire.circuit_id && `Circuit ${wire.circuit_id}`), more: wire.circuit_id, waits: waiting[wire.id] === 'Loose end', note: waiting[wire.id] || (scale > 0 && wirePlanMeasure(wire, scale)?.label) || '' }
    })
  }
  if (kind === 'opening') {
    const names = { door: 0, window: 0 }
    return (draft.openings || []).filter(live).map(item => ({ id: item.id, title: item.unsure ? 'Door or window' : `${item.kind === 'door' ? 'Door' : 'Window'} ${++names[item.kind]}`, waits: isSuggestion(item), note: isSuggestion(item) ? 'Suggested' : formatWallMeasure(openingWidth(item), scale, unit) }))
  }
  if (kind === 'wall') return draft.walls.filter(live).map((wall, index) => ({ id: wall.id, title: `Wall ${index + 1}`, note: formatWallMeasure(wallLength(wall), scale, unit) }))
  if (kind === 'furniture') return draft.furniture.map(item => ({ id: item.id, piece: furniturePiece(item.kind), title: furniturePiece(item.kind)?.name || 'Furniture', place: roomAt(item.center, draft.rooms) })).sort((one, other) => compareLabels(one.place || '', other.place || '') || compareLabels(one.title, other.title))
  return draft.rooms.filter(live).map(room => ({ id: room.id, title: room.name || 'Room without a name', note: scale > 0 ? roomMeasurementLabels(roomMeasurements(room.boundary, scale), unit).area : '' }))
}

/** `tall` puts the buttons under a longer text. */
export function ProblemRow({ children, actions, tall = false }) {
  return <div className={`flex min-h-11 shrink-0 rounded-lg bg-[#fff6f1] pr-1 pl-3 ${tall ? 'flex-col pt-2 pb-1' : 'items-center justify-between gap-2 py-1'}`}><span>{children}</span><span className={`flex shrink-0 gap-1 ${tall ? '-ml-2' : ''}`}>{actions}</span></div>
}
export const Small = props => <SmallButton variant="ghost" className="min-h-9 px-2 underline underline-offset-3" {...props}/>

/** Everything on the plan by name. A click shows it on the drawing and opens its card. */
export function ItemsList({ editor, kind, onKind, find, onFind, onSuggest, onPlacePanel }) {
  const { canEdit, draft, state, studioBOM, presentations, scores, toCheck, preferences, selected, setSelected, locateItem, addEntity, pushDraft, editWireNetwork, acceptSuggestions, acceptSuggestedDevices, removeSuggestedDevices } = editor
  const id = useId(), scale = state.record.routing_context?.pixels_per_meter, unit = preferences.units === 'imperial' ? 'ft' : 'm', otherFloors = studioBOM?.planning?.other_floors || NONE
  const rows = useMemo(() => listRows({ kind, draft, otherFloors, presentations, scores, toCheck, scale, unit }), [kind, draft, otherFloors, presentations, scores, toCheck, scale, unit])
  const words = plain(find).split(/\s+/).filter(Boolean), matches = rows.filter(row => words.every(word => plain([row.title, row.place, row.group, row.more, row.note].join(' ')).includes(word)))
  const groups = kind === 'symbol' ? GROUPS.map(name => ({ name, rows: matches.filter(row => row.group === name).sort((one, other) => compareLabels(one.title, other.title)) })).filter(group => group.rows.length) : [{ rows: matches }]
  const problems = kind === 'wiring' ? wiringProblems({ draft, presentations, otherFloors }) : [], twice = kind === 'wiring' ? duplicateSourceTraces(draft.wirings) : []
  const found = kind === 'opening' ? (draft.openings || []).filter(isSuggestion) : [], sure = found.filter(item => !item.unsure)
  const lost = kind === 'wiring' ? draft.wirings.filter(wire => wire.origin === 'generated' && wire.disposition === 'rejected' && isHomerun(draft.symbols.find(symbol => symbol.id === wire.source_device_id), presentations)) : []
  const suggested = kind === 'symbol' ? (draft.proposals || []).map(item => item.id) : []
  const symbols = new Map(draft.symbols.map(symbol => [symbol.id, symbol])), homeruns = (problems.find(({ key }) => key === 'suggested')?.items || []).map(({ id: wire }) => draft.wirings.find(row => row.id === wire))
    .filter(wire => wire.origin === 'generated' && isHomerun(symbols.get(wire.source_device_id), presentations))
  const mark = (wires, disposition) => { const ids = new Set(wires.map(wire => wire.id)); editWireNetwork(current => applyWireEdits(current, current.wirings.map(wire => ids.has(wire.id) ? { ...wire, disposition } : wire))) }
  return <>
    <div className="flex flex-col gap-2">
      <label className="sr-only" htmlFor={`${id}-kind`}>What to list</label><NativeSelect id={`${id}-kind`} value={kind} onChange={event => { onKind(event.target.value); onFind('') }}>{LISTS.map(([value, label]) => <option key={value} value={value}>{label}, {(draft[listOf(value)] || []).filter(live).length}</option>)}</NativeSelect>
      <label className="sr-only" htmlFor={`${id}-find`}>Find in this list</label><Input id={`${id}-find`} type="search" autoComplete="off" placeholder="Find by name or room" value={find} onChange={event => onFind(event.target.value)}/>
    </div>
    {kind === 'symbol' && toCheck.length > 0 && <ProblemRow actions={<Small onClick={() => locateItem({ kind: 'symbol', id: toCheck[0].id })}>Show</Small>}><b>{toCheck.length}</b> {toCheck.length === 1 ? 'device' : 'devices'} to check</ProblemRow>}
    {suggested.length > 0 && <ProblemRow tall actions={<><Small aria-label="Show the first suggested device" onClick={() => locateItem({ kind: 'proposal', id: suggested[0] })}>Show</Small>{canEdit && <><Small aria-label="Add all suggested devices" onClick={() => acceptSuggestedDevices(suggested)}>Add all</Small><Small aria-label="Remove all suggested devices" onClick={() => removeSuggestedDevices(suggested)}>Remove all</Small></>}</>}><b>{suggested.length}</b> suggested {suggested.length === 1 ? 'device waits' : 'devices wait'} for your answer</ProblemRow>}
    {problems.filter(({ key, items }) => !(canEdit && key === 'suggested' && items.length === homeruns.length)).map(({ key, one, many, items }) => <ProblemRow key={key} tall={['nopanel', 'guess', 'floors'].includes(key)} actions={<><Small aria-label={key === 'nopanel' || key === 'guess' ? `Show the first homerun${key === 'guess' ? ' with a guessed panel' : ' without a panel'}` : `Show the ${items.length === 1 ? one : many}`} onClick={() => locateItem({ kind: items[0].kind, id: items[0].id })}>Show</Small>
      {canEdit && key === 'nopanel' && onPlacePanel && <Small onClick={onPlacePanel}>Place the panel</Small>}
      {canEdit && key === 'guess' && <Small onClick={() => pushDraft(confirmPanels(draft, items.map(item => item.id)))}>{items.length === 1 ? 'That is right' : 'They are all right'}</Small>}</>}><b>{items.length}</b> {items.length === 1 ? one : many}</ProblemRow>)}
    {homeruns.length > 0 && canEdit && <ProblemRow actions={<><Small aria-label="Show the first homerun route" onClick={() => locateItem({ kind: 'wiring', id: homeruns[0].id })}>Show</Small><Small onClick={() => editWireNetwork(current => acceptRoutes(current, homeruns.map(wire => wire.id), presentations))}>Accept {homeruns.length === 1 ? 'it' : 'all'}</Small></>}><b>{homeruns.length}</b> {homeruns.length === 1 ? 'homerun' : 'homeruns'} to accept</ProblemRow>}
    {found.length > 0 && <ProblemRow actions={<><Small aria-label="Show the first suggested door or window" onClick={() => locateItem({ kind: 'opening', id: found[0].id })}>Show</Small>{canEdit && sure.length > 0 && <Small aria-label={`Accept ${count(sure.length, 'suggested door or window', 'suggested doors and windows')}`} onClick={() => acceptSuggestions(sure.map(item => item.id))}>Accept {sure.length === found.length ? found.length === 1 ? 'it' : 'all' : sure.length}</Small>}</>}><b>{found.length}</b> suggested</ProblemRow>}
    {twice.length > 0 && <ProblemRow actions={<><Small aria-label="Show a wire that is on the plan twice" onClick={() => locateItem({ kind: 'wiring', id: twice[0].id })}>Show</Small>{canEdit && <Small onClick={() => mark(twice, 'rejected')}>Remove</Small>}</>}><b>{twice.length}</b> {twice.length === 1 ? 'wire is' : 'wires are'} on the plan twice</ProblemRow>}
    {lost.length > 0 && canEdit && <ProblemRow actions={<Small onClick={() => mark(lost, 'unresolved')}>Bring back</Small>}>You removed {count(lost.length, 'wire', 'wires')} to the panel</ProblemRow>}
    {groups.map(group => <section key={group.name || kind} aria-label={group.name || LISTS.find(([value]) => value === kind)[1]}>
      {(group.name || kind === 'wiring' && group.rows.length > 1) && <div className="flex min-h-10.5 items-center gap-2.5"><h3 className="m-0 text-lg font-semibold">{group.name || 'Wires'}</h3><span className="font-semibold text-muted-foreground">{group.rows.length}</span>{group.rows.length > 1 && group.name !== 'Suggested' && <Small aria-label={`Select all: ${group.name || 'Wires'}`} className="ml-auto min-h-9 px-2 underline underline-offset-3" onClick={() => { const items = group.rows.map(row => ({ kind, id: row.id })); setSelected({ ...items.at(-1), items }) }}>Select all</Small>}</div>}
      <ul className="m-0 list-none p-0">{group.rows.map(row => <li key={row.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_48px]">
        <button type="button" data-item={row.id} aria-pressed={isSelected(selected, row.kind || kind, row.id)} onClick={event => locateItem({ kind: row.kind || kind, id: row.id }, event)} className="flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-1.5 py-1 text-left text-base leading-snug text-foreground transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring aria-pressed:bg-[#e3edff] aria-pressed:shadow-[inset_0_0_0_2px_#2563eb]">
          {row.picture !== undefined && <KindPicture legendId={row.picture}/>}
          {row.piece && <span className="grid size-8 shrink-0 place-items-center"><FurnitureSymbol piece={row.piece} style={{ width: 30 * Math.min(1, row.piece.size[0] / row.piece.size[1]), height: 30 * Math.min(1, row.piece.size[1] / row.piece.size[0]) }}/></span>}
          <span className="min-w-0 flex-1 wrap-anywhere">{row.title}{row.place && <span className="block text-[15px] text-muted-foreground">{row.place}</span>}</span>
          {row.note && (row.waits ? <Badge variant="warning">{row.note}</Badge> : <span className="shrink-0 text-[15px] whitespace-nowrap text-muted-foreground">{row.note}</span>)}
        </button>
      </li>)}</ul>
    </section>)}
    {!matches.length && <Note>{words.length ? `Nothing matches “${find.trim()}”.` : { symbol: 'No devices on this plan yet. Choose “Add a device” on the left.', wiring: 'No wires on this plan yet. Choose “Draw a wire” on the left.', wall: 'No walls on this plan yet. Choose “Draw a wall” on the left.', opening: 'No doors or windows on this plan yet. Choose “Add a door or window” on the left.', room: 'No rooms on this plan yet. Choose “Draw a room” on the left.', furniture: 'No furniture on this plan yet. Choose “Add furniture” on the left.' }[kind]}</Note>}
    {canEdit && kind === 'symbol' && onSuggest && <SmallButton id="suggest-devices" className="self-start" onClick={onSuggest}>Suggest devices</SmallButton>}
    {canEdit && !['symbol', 'opening', 'furniture'].includes(kind) && <SmallButton className="self-start" onClick={() => addEntity(kind)}>Add a {kind === 'wiring' ? 'wire' : kind} in the middle</SmallButton>}
  </>
}
