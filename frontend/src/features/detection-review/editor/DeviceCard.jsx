import { useId, useRef, useState } from 'react'
import { groupLegendChoices } from '../../../api/legendChoices.js'
import { isWiringLegend } from '../../../api/symbolLegends.js'
import { Checkbox } from '../../../components/ui/checkbox.jsx'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { WIRE_COUNT_CHECK } from '../../admin/catalogWords.js'
import { detachDevice } from '../deviceConnections.js'
import { relatedSymbolIds } from '../devicePresentation.js'
import { acceptRoutes, choosePanel, confirmPanels, isGuess, isHomerun, isPlaceAssumed, isPowerPanelName, keepApart, marksWithoutPanel, marksWithoutRoute, powerMarks, powerPanels, whyNoRoute } from '../homerunRoutes.js'
import { roomAt } from '../deviceScores.js'
import { CardMore, CardTitle, Facts, Note, NumberField, Pair, PointFields, Question, SmallButton } from './CardParts.jsx'
import { PlacementHint } from './PlacementHint.jsx'
import { OtherFloorDialog, OtherFloorWay } from './OtherFloor.jsx'
import { deviceNote, deviceTitles, live, otherFloorName, routeToPanel } from './planTodo.js'

const REFERENCES = [['device_center', 'The middle of the device'], ['box_bottom', 'The bottom of the box'], ['connection_terminal', 'The point where the wire joins'], ['legacy_unspecified', 'Not recorded']]

/** Not panels of this plan, in the list of panels. */
const BEYOND = '__beyond__', ANOTHER = '__another__'

/** What to do about a homerun that has no route, by the reason the server gives. */
const NO_ROUTE = {
  closed: ['No way to the panel was found', 'The software could not work out a way inside this plan. Draw the wire to the panel yourself.'],
  late: ['This way was not worked out in time', 'The plan is large. Try again, or draw the wire to the panel yourself.'],
  arrows: ['Which wire leaves this homerun?', 'More than one wire on the drawing ends at this mark. Take off the ones that do not belong to it, and the way to the panel appears.'],
  name: ['The panel on this mark was not found', 'The mark names a panel that is not on this plan. Give the right panel that name, or choose the panel below.'],
  other: ['No kind of route is suggested here', 'The software only suggests ways for homeruns of power circuits. Draw this wire yourself.'],
  none: ['No wire to the panel yet', 'Draw the wire from this mark to its panel.'],
}

/** Which conduit an accepted homerun runs in, when others run beside it. The server decides with VED's table. */
function ConduitOf({ run, sharing, canEdit, onKeepApart }) {
  if (!sharing && !run.conduit_separate) return null
  const others = sharing?.shared ? sharing.path_ids.length - 1 : 0
  const why = { no_wire: 'Its own, until the wire is chosen', too_many: 'Its own. The wires do not fit in one conduit' }
  const said = run.conduit_separate ? 'Its own, as you chose' : others ? `Shared with ${others === 1 ? 'another homerun' : `${others} homeruns`}` : why[sharing.reason] || 'Its own. VED has not set how many wires fit in one conduit'
  return <div className="flex flex-col items-start gap-1.5"><span className="text-[15px] font-semibold">Conduit</span><p className="m-0">{said}</p>
    {!run.conduit_separate && sharing?.estimated && <p className="m-0 text-[15px] text-muted-foreground">Estimated. {WIRE_COUNT_CHECK}</p>}
    {canEdit && (run.conduit_separate || others > 0) && <SmallButton onClick={() => onKeepApart(!run.conduit_separate)}>{run.conduit_separate ? 'Let it share' : 'Give it its own'}</SmallButton>}</div>
}

export function DeviceCard({ editor, moving, onMove, onPlacePanel }) {
  const { canEdit, draft, state, scores, presentations, toCheck, selectedEntity: device, focusDeviceHeight, updateSymbol, updateDeviceType, removeSymbol, pushDraft, homeruns, openProduct, selected, editWireNetwork, studioBOM } = editor
  const id = useId(), type = useRef(null), about = presentations[device.id]
  const asked = toCheck.some(symbol => symbol.id === device.id), others = relatedSymbolIds(draft.symbols, device.id, state.record).length - 1
  // An answer about one doubtful device is not an answer about the others like it.
  const [all, setAll] = useState(!asked), change = patch => updateDeviceType(patch, !all)
  const provisional = about.gangProposal?.basis === 'user_requested_default', walls = draft.walls.filter(wall => wall.disposition !== 'rejected')
  const wired = draft.wirings.some(wire => wire.disposition !== 'rejected' && wire.device_attachments?.some(contact => contact.symbol_id === device.id))
  const scale = state.record.routing_context?.pixels_per_meter, route = about.family !== 'panel' && routeToPanel({ draft, presentations, id: device.id })
  const homerun = isHomerun(device, presentations), run = homerun && draft.wirings.find(wire => live(wire) && wire.origin === 'generated' && wire.source_device_id === device.id)
  // With several panels on the drawing the software guesses the one with the shortest way, and the designer says which one it is.
  const panels = homerun ? powerPanels(draft.symbols, presentations) : [], open = run ? run.assignment_state === 'unresolved' : true, meant = device.homerun_panel_id || run?.target_id || ''
  const guessed = new Set(draft.wirings.filter(isGuess).map(wire => wire.source_device_id)), lost = marksWithoutPanel(draft, presentations), aimless = lost.some(mark => mark.id === device.id), guess = isGuess(run) && panels.length > 0
  const rest = [...lost, ...powerMarks(draft.symbols, presentations).filter(mark => guessed.has(mark.id))].filter(mark => mark.id !== device.id)
  const power = homerun && powerMarks([device], presentations).length > 0
  // Its panel can also be on another floor. Only the designer says so: the software never guesses that.
  const [choosing, setChoosing] = useState(false), beyond = homerun && device.homerun_other_floor, elsewhere = power && canEdit && Boolean(state.plansElsewhere || beyond)
  const beyondPart = beyond && studioBOM?.planning?.other_floors?.find(part => part.mark_id === device.id), beyondName = beyond && otherFloorName(beyondPart)
  // A question stands on top. The lengths stand with the rest of the way.
  const beyondWay = beyond && <OtherFloorWay editor={editor} mark={device} onChoose={() => setChoosing(true)}/>
  const settledMarks = new Set(draft.wirings.filter(wire => live(wire) && wire.origin === 'generated' && wire.assignment_state !== 'unresolved').map(wire => wire.source_device_id)), unwired = new Set(marksWithoutRoute(draft, presentations).map(mark => mark.id))
  const undecided = powerMarks(draft.symbols, presentations).filter(mark => mark.id !== device.id && !mark.homerun_panel_id && !mark.homerun_other_floor && !settledMarks.has(mark.id) && (unwired.has(mark.id) || draft.wirings.some(wire => live(wire) && wire.origin === 'generated' && wire.source_device_id === mark.id)))
  const choice = (panels.length > 1 || elsewhere) && open && canEdit, value = beyond ? BEYOND : panels.some(panel => panel.id === meant) ? meant : ''
  // The route follows every change on the plan. Until the server answers, the one on screen can be out of date.
  const working = homerun && homeruns?.status === 'working', failed = homerun && homeruns?.status === 'failed' && open, settled = homerun && !run && !working && !failed
  const notes = homeruns?.notes || state.record.draft_wiring_limitations || []
  // The server's notes: no way was found at all, or the way crosses walls because they close the room off.
  const why = settled && whyNoRoute(notes, device.id)
  const lone = settled && power && !beyond && (why === 'panel' || !panels.length)
  const missing = settled && !lone && (why || beyond || !(choice && aimless)) && (power ? marksWithoutRoute({ symbols: [device], wirings: draft.wirings }, presentations).length > 0 && (NO_ROUTE[why] || NO_ROUTE.none) : !wired && NO_ROUTE.other)
  const crossed = run && Number(notes.map(note => note.startsWith(`${device.id}: `) && note.match(/crosses (\d+) wall/)?.[1]).find(Boolean) || 0)
  const titles = homerun ? deviceTitles({ draft, presentations }) : {}, [alike, setAlike] = useState(false)
  const way = working ? 'Working it out…' : !route ? 'No route' : `${scale > 0 ? `${(route.length / scale).toFixed(1)} m on the plan` : 'Shown in blue'}${route.suggested ? ', suggested' : ''}${isPlaceAssumed(run) && !route.suggested ? ', in the ceiling, estimated' : ''}`
  // Nobody typed the height of this panel, so the usual one of VED's settings counts.
  const usual = isPowerPanelName(about.name) && state.record.routing_context?.mounting_defaults?.panel, untyped = Number.isFinite(usual) && (device.mounting_height_meters == null ? !device.mounting_reference || device.mounting_reference === 'device_center' : device.mounting_height_source === 'ved_default')
  const place = roomAt(device.center, draft.rooms), note = [place && `In ${place}`, deviceNote(device, scores)].filter(Boolean).join('. ')
  return <>
    <CardTitle note={note}>{about.name}</CardTitle>
    {asked && (about.mapped ? <Question title={`Is “${about.name}” right?`} actions={canEdit && <><SmallButton variant="secondary" onClick={() => updateSymbol({ ...device, disposition: 'accepted' })}>Yes, keep it</SmallButton><SmallButton onClick={() => type.current?.querySelector('select')?.focus()}>No, change it</SmallButton><SmallButton onClick={() => removeSymbol(device.id)}>Not a device</SmallButton></>}>The software was not sure (score {scores[device.id].toFixed(2)}). Compare it with the drawing.</Question>
      : <Question title="What is this?">The software found a mark here but no type that fits. Choose its type, or remove it.</Question>)}
    {!asked && !wired && about.family !== 'annotation' && about.family !== 'panel' && draft.wirings.length > 0 && <Question title="No wire reaches this device yet">Draw a wire to it, or drag the end of a wire onto it.</Question>}
    {choice && aimless && !working && !failed && !why && <Question title="Which panel does this go to?">The drawing has {panels.length} panels. Read the letters on the mark, then choose the panel below.</Question>}
    {failed && <Question title="The way to the panel is not up to date" actions={<SmallButton variant="secondary" onClick={homeruns.retry}>Try again</SmallButton>}>The server did not answer. Your changes are still here.</Question>}
    {lone && <Question title="No panel on this plan" actions={canEdit && <>{onPlacePanel && <SmallButton variant="secondary" onClick={onPlacePanel}>Place the panel</SmallButton>}{elsewhere && <SmallButton onClick={() => setChoosing(true)}>It is on another floor</SmallButton>}</>}>The wire needs a panel to go to. Place it where it stands, and the wire appears.</Question>}
    {beyondPart?.state !== 'ok' && beyondWay}
    {choosing && <OtherFloorDialog editor={editor} mark={device} others={undecided} onClose={() => setChoosing(false)}/>}
    {missing && <Question title={missing[0]} actions={canEdit && why === 'late' && homeruns && <SmallButton variant="secondary" onClick={homeruns.again}>Try again</SmallButton>}>{missing[1]}</Question>}
    {guess && !working && !failed && <Question title={`Does this go to ${titles[run.target_id]}?`} actions={canEdit && <SmallButton variant="secondary" onClick={() => pushDraft(confirmPanels(draft, [device.id]))}>Yes, it does</SmallButton>}>Our guess: its way is the shortest. Read the letters on the mark, or choose another panel below. It is not counted before you answer.</Question>}
    {homerun && run && !guess && route?.suggested && canEdit && !working && !failed && <Question title={beyond ? `Is this way to ${beyondName} right?` : 'Is this way to the panel right?'} actions={<SmallButton variant="secondary" onClick={() => editWireNetwork(current => acceptRoutes(current, [run.id], presentations))}>Accept this route</SmallButton>}>The software suggested it.{crossed > 0 && ` It crosses ${crossed === 1 ? 'a wall' : `${crossed} walls`}, above the ceiling or under the floor.`} {isPlaceAssumed(run) && 'The drawing does not say where it runs, so it counts in the ceiling, as an estimate. '}Compare it with the drawing. You can also change the wire itself.</Question>}
    {provisional && !device.gang_count_confirmed && <Question title="Is this a one-gang switch?" actions={canEdit && <SmallButton variant="secondary" disabled={!device.symbol_legend_id} onClick={() => updateDeviceType({ symbol_legend_id: device.symbol_legend_id, gang_count_confirmed: true })}>Yes, it is</SmallButton>}>The drawing does not say how many switches share the box. Choose another type if it is not one.</Question>}
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <div ref={type}><FormField id={`${id}-type`} label="Type">{field => <NativeSelect {...field} value={device.symbol_legend_id || ''} onChange={event => change({ symbol_legend_id: event.target.value ? Number(event.target.value) : null, custom_unit_price: null, ...(provisional ? { gang_count_confirmed: Boolean(event.target.value) } : {}) })}>
        <option value="">Not chosen</option>
        {groupLegendChoices(state.legends, { selectedId: device.symbol_legend_id }).filter(legend => !isWiringLegend(legend) || legend.id === device.symbol_legend_id).map(legend => <option key={legend.id} value={legend.id}>{legend.displayName}</option>)}
      </NativeSelect>}</FormField></div>
      {others > 0 && <label className="-mt-1.5 flex cursor-pointer items-center gap-2.5 text-[15px]"><Checkbox checked={all} onChange={event => setAll(event.target.checked)}/>Also change the {others === 1 ? 'other one' : `${others} others`} like it</label>}
      {choice && <FormField id={`${id}-panel`} label="Goes to">{field => <NativeSelect {...field} value={value} onChange={event => event.target.value === ANOTHER ? setChoosing(true) : event.target.value !== BEYOND && pushDraft(choosePanel(draft, [device.id, ...(alike ? rest.map(mark => mark.id) : [])], event.target.value))}>
          {(panels.length !== 1 || !value) && <option value="">Not chosen</option>}{panels.map(panel => <option key={panel.id} value={panel.id}>{titles[panel.id]}{guess && panel.id === run.target_id && ', our guess'}</option>)}{beyond && <option value={BEYOND}>{beyondName}</option>}{elsewhere && <option value={ANOTHER}>{beyond ? 'Another way to another floor…' : 'A panel on another floor…'}</option>}
        </NativeSelect>}</FormField>}
      {choice && (aimless || guess) && rest.length > 0 && <label className="-mt-1.5 flex cursor-pointer items-center gap-2.5 text-[15px]"><Checkbox checked={alike} onChange={event => setAlike(event.target.checked)}/>Also for the {rest.length === 1 ? 'other homerun' : `${rest.length} other homeruns`} not confirmed yet</label>}
      {about.family === 'panel' && <FormField id={`${id}-name`} label="Name" hint="The letters on the drawing, such as LP. The lists use this name.">{field => <Input {...field} maxLength={40} autoComplete="off" value={device.panel_name || ''} onChange={event => updateSymbol({ ...device, panel_name: event.target.value.trim() ? event.target.value : null })}/>}</FormField>}
      <Pair>
        {homerun && !choice ? <div className="flex flex-col gap-1.5"><span className="text-[15px] font-semibold">Goes to</span><p className="m-0 flex min-h-11 items-center">{route?.beyond ? beyondName || 'A panel on another floor' : route && titles[route.end] || 'No panel yet'}</p></div>
          : !homerun && <NumberField id={`${id}-height`} data-device-height autoFocus={focusDeviceHeight} label="Height, m" max={100} step="0.01" placeholder={untyped ? String(usual) : undefined} hint={untyped ? 'Estimated. Type the real height.' : undefined} value={device.mounting_height_meters} onChange={value => updateSymbol({ ...device, mounting_height_meters: value, mounting_reference: device.mounting_reference || (device.mounting_height_meters == null ? 'device_center' : 'legacy_unspecified'), mounting_height_source: 'designer' })}/>}
        {about?.family !== 'panel' && <div className="flex flex-col gap-1.5"><span className="text-[15px] font-semibold">To the panel</span><p className="m-0 flex min-h-11 items-center">{way}</p></div>}
      </Pair>
      {beyondPart?.state === 'ok' && beyondWay}
      {homerun && run && !open && <ConduitOf run={run} canEdit={canEdit} sharing={studioBOM?.planning?.homerun_conduits?.find(entry => entry.path_ids.includes(run.id))} onKeepApart={apart => editWireNetwork(current => keepApart(current, run.id, apart))}/>}
      {canEdit && <div className="flex flex-wrap gap-2"><SmallButton aria-pressed={moving} variant={moving ? 'secondary' : 'outline'} onClick={onMove}>{moving ? 'Stop moving' : 'Move'}</SmallButton><SmallButton onClick={() => openProduct(selected)}>Brand and product</SmallButton><SmallButton variant="destructive" onClick={() => removeSymbol(device.id)}>Remove</SmallButton></div>}
      {canEdit && device.disposition === 'added' && device.symbol_legend_id && <PlacementHint key={`${device.symbol_legend_id}:${place}`} floorPlanId={state.record.floor_plan_id} legendId={device.symbol_legend_id} room={place}/>}
      <CardMore open={focusDeviceHeight}>
        <Facts items={[['Found by', device.disposition === 'added' || !(device.id in scores) && !about.trainingLegend ? 'Placed by hand' : `The software${device.id in scores ? `, score ${scores[device.id].toFixed(2)}` : ''}`], ['On the drawing', about.trainingLegend && `${about.trainingLegend.name}, entry ${about.trainingLegend.legend_entry}`], ['Circuit', run?.circuit_id]]}/>
        {!homerun && <><FormField id={`${id}-reference`} label="Measure the height to">{field => <NativeSelect {...field} value={device.mounting_reference || 'legacy_unspecified'} onChange={event => updateSymbol({ ...device, mounting_reference: event.target.value, mounting_height_source: 'designer' })}>{REFERENCES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect>}</FormField>
        <NumberField id={`${id}-joint`} label="Wire joint, m above or below" hint="Leave it empty if the wire joins at the height above." min={-10} max={10} step="0.001" value={device.terminal_offset_meters} onChange={value => updateSymbol({ ...device, terminal_offset_meters: value })}/>
        <FormField id={`${id}-wall`} label="On the wall">{field => <NativeSelect {...field} value={device.mounting_wall_id ?? ''} onChange={event => updateSymbol({ ...device, mounting_wall_id: event.target.value || null })}><option value="">The nearest one</option>{walls.map((wall, index) => <option key={wall.id} value={wall.id}>Wall {index + 1}</option>)}</NativeSelect>}</FormField>
        </>}
        <NumberField id={`${id}-price`} label="Your own price for one, PHP" hint="It also counts for the others like it. VED’s price list does not change." max={1e9} step="0.01" value={device.custom_unit_price} onChange={value => change({ custom_unit_price: value })}/>
        <PointFields id={`${id}-place`} label="Place on the drawing" value={device.center} onChange={center => updateSymbol({ ...device, center })}/>
        {wired && <SmallButton onClick={() => pushDraft(detachDevice(draft, device.id))}>Take it off the wire</SmallButton>}
      </CardMore>
    </fieldset>
    {!canEdit && <Note>Only the plan’s designer can change it.</Note>}
  </>
}
