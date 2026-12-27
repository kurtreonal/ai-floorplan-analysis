import { useId, useRef, useState } from 'react'
import { groupLegendChoices } from '../../../api/legendChoices.js'
import { isWiringLegend } from '../../../api/symbolLegends.js'
import { Checkbox } from '../../../components/ui/checkbox.jsx'
import { FormField } from '../../../components/ui/form-field.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { detachDevice } from '../deviceConnections.js'
import { relatedSymbolIds } from '../devicePresentation.js'
import { acceptRoutes, choosePanel, isHomerun, marksWithoutPanel, powerPanels } from '../homerunRoutes.js'
import { roomAt } from '../deviceScores.js'
import { CardMore, CardTitle, Facts, Note, NumberField, Pair, PointFields, Question, SmallButton } from './CardParts.jsx'
import { PlacementHint } from './PlacementHint.jsx'
import { deviceNote, deviceTitles, live, routeToPanel } from './planTodo.js'

const REFERENCES = [['device_center', 'The middle of the device'], ['box_bottom', 'The bottom of the box'], ['connection_terminal', 'The point where the wire joins'], ['legacy_unspecified', 'Not recorded']]

export function DeviceCard({ editor, moving, onMove }) {
  const { canEdit, draft, state, scores, presentations, toCheck, selectedEntity: device, focusDeviceHeight, updateSymbol, updateDeviceType, removeSymbol, pushDraft, saveReview, openProduct, selected, editWireNetwork } = editor
  const id = useId(), type = useRef(null), about = presentations[device.id]
  const asked = toCheck.some(symbol => symbol.id === device.id), others = relatedSymbolIds(draft.symbols, device.id, state.record).length - 1
  // An answer about one doubtful device is not an answer about the others like it.
  const [all, setAll] = useState(!asked), change = patch => updateDeviceType(patch, !all)
  const provisional = about.gangProposal?.basis === 'user_requested_default', walls = draft.walls.filter(wall => wall.disposition !== 'rejected')
  const wired = draft.wirings.some(wire => wire.disposition !== 'rejected' && wire.device_attachments?.some(contact => contact.symbol_id === device.id))
  const scale = state.record.routing_context?.pixels_per_meter, route = about.family !== 'panel' && routeToPanel({ draft, presentations, id: device.id })
  const homerun = isHomerun(device, presentations), run = homerun && draft.wirings.find(wire => live(wire) && wire.origin === 'generated' && wire.source_device_id === device.id)
  // With several panels on the drawing the designer says which one: the software does not guess.
  const panels = homerun ? powerPanels(draft.symbols, presentations) : [], open = run ? run.assignment_state === 'unresolved' : true, meant = device.homerun_panel_id || run?.target_id || ''
  const undecided = marksWithoutPanel(draft, presentations), aimless = undecided.some(mark => mark.id === device.id), rest = undecided.filter(mark => mark.id !== device.id)
  const choice = panels.length > 1 && open && canEdit
  const saved = state.record.review?.symbols?.find(symbol => symbol.id === device.id)?.homerun_panel_id ?? null, unsaved = saved !== (device.homerun_panel_id ?? null)
  const waiting = choice && unsaved && panels.some(panel => panel.id === device.homerun_panel_id) && run?.target_id !== device.homerun_panel_id
  // The server's notes: no way was found at all, or the way crosses walls because they close the room off.
  const closed = homerun && !run && !unsaved && state.record.draft_wiring_limitations?.some(note => note.startsWith(`${device.id}: no permitted`))
  const lone = homerun && !run && !unsaved && state.record.draft_wiring_limitations?.some(note => note.startsWith(`${device.id}: select a plan containing`))
  const crossed = run && Number(state.record.draft_wiring_limitations?.map(note => note.startsWith(`${device.id}: `) && note.match(/crosses (\d+) wall/)?.[1]).find(Boolean) || 0)
  const titles = homerun ? deviceTitles({ draft, presentations }) : {}, [alike, setAlike] = useState(false)
  const way = !route ? 'No route' : `${scale > 0 ? `${(route.length / scale).toFixed(1)} m on the plan` : 'Shown in blue'}${route.suggested ? ', suggested' : ''}`
  const place = roomAt(device.center, draft.rooms), note = [place && `In ${place}`, deviceNote(device, scores)].filter(Boolean).join('. ')
  return <>
    <CardTitle note={note}>{about.name}</CardTitle>
    {asked && (about.mapped ? <Question title={`Is “${about.name}” right?`} actions={canEdit && <><SmallButton variant="secondary" onClick={() => updateSymbol({ ...device, disposition: 'accepted' })}>Yes, keep it</SmallButton><SmallButton onClick={() => type.current?.querySelector('select')?.focus()}>No, change it</SmallButton><SmallButton onClick={() => removeSymbol(device.id)}>Not a device</SmallButton></>}>The software was not sure (score {scores[device.id].toFixed(2)}). Compare it with the drawing.</Question>
      : <Question title="What is this?">The software found a mark here but no type that fits. Choose its type, or remove it.</Question>)}
    {!asked && !wired && about.family !== 'annotation' && about.family !== 'panel' && draft.wirings.length > 0 && <Question title="No wire reaches this device yet">Draw a wire to it, or drag the end of a wire onto it.</Question>}
    {choice && aimless && <Question title="Which panel does this go to?">The drawing has {panels.length} panels. Read the letters on the mark, then choose the panel below.</Question>}
    {waiting && <Question title="Save to see the route" actions={<SmallButton variant="secondary" onClick={saveReview}>Save draft</SmallButton>}>The way to {titles[device.homerun_panel_id]} is suggested when the plan is saved.</Question>}
    {lone && <Question title="No panel on this plan">The wire needs a panel to go to. Add the panel where it stands, then save to see the wire.</Question>}
    {closed && <Question title="No way to the panel was found">The software could not work out a way inside this plan. Draw the wire to the panel yourself.</Question>}
    {homerun && run && route?.suggested && canEdit && !waiting && <Question title="Is this way to the panel right?" actions={run.installation_method && run.installation_method !== 'unknown' && <SmallButton variant="secondary" onClick={() => editWireNetwork(current => acceptRoutes(current, [run.id], presentations))}>Accept this route</SmallButton>}>The software suggested it.{crossed > 0 && ` It crosses ${crossed === 1 ? 'a wall' : `${crossed} walls`}, above the ceiling or under the floor.`} Compare it with the drawing. You can also change the wire itself.</Question>}
    {provisional && !device.gang_count_confirmed && <Question title="Is this a one-gang switch?" actions={canEdit && <SmallButton variant="secondary" disabled={!device.symbol_legend_id} onClick={() => updateDeviceType({ symbol_legend_id: device.symbol_legend_id, gang_count_confirmed: true })}>Yes, it is</SmallButton>}>The drawing does not say how many switches share the box. Choose another type if it is not one.</Question>}
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <div ref={type}><FormField id={`${id}-type`} label="Type">{field => <NativeSelect {...field} value={device.symbol_legend_id || ''} onChange={event => change({ symbol_legend_id: event.target.value ? Number(event.target.value) : null, custom_unit_price: null, ...(provisional ? { gang_count_confirmed: Boolean(event.target.value) } : {}) })}>
        <option value="">Not chosen</option>
        {groupLegendChoices(state.legends, { selectedId: device.symbol_legend_id }).filter(legend => !isWiringLegend(legend) || legend.id === device.symbol_legend_id).map(legend => <option key={legend.id} value={legend.id}>{legend.displayName}</option>)}
      </NativeSelect>}</FormField></div>
      {others > 0 && <label className="-mt-1.5 flex cursor-pointer items-center gap-2.5 text-[15px]"><Checkbox checked={all} onChange={event => setAll(event.target.checked)}/>Also change the {others === 1 ? 'other one' : `${others} others`} like it</label>}
      {choice && <FormField id={`${id}-panel`} label="Goes to">{field => <NativeSelect {...field} value={panels.some(panel => panel.id === meant) ? meant : ''} onChange={event => pushDraft(choosePanel(draft, [device.id, ...(alike ? rest.map(mark => mark.id) : [])], event.target.value))}>
          <option value="">Not chosen</option>{panels.map(panel => <option key={panel.id} value={panel.id}>{titles[panel.id]}</option>)}
        </NativeSelect>}</FormField>}
      {choice && aimless && rest.length > 0 && <label className="-mt-1.5 flex cursor-pointer items-center gap-2.5 text-[15px]"><Checkbox checked={alike} onChange={event => setAlike(event.target.checked)}/>Also for the {rest.length === 1 ? 'other homerun' : `${rest.length} other homeruns`} without a panel</label>}
      <Pair>
        {homerun && !choice ? <div className="flex flex-col gap-1.5"><span className="text-[15px] font-semibold">Goes to</span><p className="m-0 flex min-h-11 items-center">{route && titles[route.end] || 'No panel yet'}</p></div>
          : !homerun && <NumberField id={`${id}-height`} data-device-height autoFocus={focusDeviceHeight} label="Height, m" max={100} step="0.01" value={device.mounting_height_meters} onChange={value => updateSymbol({ ...device, mounting_height_meters: value, mounting_reference: device.mounting_reference || (device.mounting_height_meters == null ? 'device_center' : 'legacy_unspecified'), mounting_height_source: 'designer' })}/>}
        {about?.family !== 'panel' && <div className="flex flex-col gap-1.5"><span className="text-[15px] font-semibold">To the panel</span><p className="m-0 flex min-h-11 items-center">{way}</p></div>}
      </Pair>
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
