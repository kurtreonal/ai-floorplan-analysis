import { legendDescription } from '../../../api/legendChoices.js'
import { displayUnit } from '../../../utils/displayUnits.js'
import { orderNamed } from '../../../utils/listOrder.js'
import { Button } from '../../../components/ui/button.jsx'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../components/ui/dropdown-menu.jsx'
import { Icon } from '../../../components/ui/icon.jsx'
import { Loading } from '../../../components/ui/loading.jsx'
import { count, price, WIRE_COUNT_CHECK } from '../../admin/catalogWords.js'
import { money } from '../../projects/projectSteps.js'
import { acceptRoutes } from '../homerunRoutes.js'
import { Note, SmallButton } from './CardParts.jsx'
import { ProblemRow, Small } from './ListsCard.jsx'
import { uncountedHomeruns } from './planTodo.js'
import { LinkButton } from './pills.jsx'

const amount = value => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value))
const PART = { wire: 'Wire', conduit: 'Conduit' }
/** The server names a group of wires after the place they run along: “Wiring paths — Ceiling”.
 *  It is estimated when nobody said where the wire runs, or how high its panel is. */
const PLACE = { Ceiling: 'in the ceiling', 'Under floor': 'under the floor' }
const placeOf = ({ name, components }) => [PLACE[name.split(' — ')[1]], (name.startsWith('Estimated connections') || components.some(part => part.place_assumed || part.panel_height_assumed)) && 'estimated'].filter(Boolean).map(word => `, ${word}`).join('')

/** One line for every material: what it is, how much of it, and what it costs. */
function lines(planning) {
  return orderNamed(planning.display_groups || []).flatMap(group => {
    const kind = group.kind === 'device' ? 'symbol' : 'wiring', items = (group.members || []).map(member => ({ kind, id: member.id }))
    return group.components.map((part, index) => {
      const product = part.client_product_name || part.material_name, name = kind === 'symbol' ? legendDescription(group.name) : part.shared_conduit ? 'Shared conduit' : PART[part.material_kind] || legendDescription(group.name)
      return { key: `${group.key}:${index}`, kind, items, name, product: product && product !== name ? product : '', quantity: Number(part.quantity), unit: part.unit, place: kind === 'wiring' ? placeOf(group) : '', price: part.unit_price, currency: part.currency, total: part.line_total,
        unscaled: part.unit === 'source pixel', fitting: group.kind === 'fitting', shared: Boolean(part.shared_purchase) && Number(part.quantity) === 0, heights: index === 0 && part.missing_vertical_inputs?.length > 0, meters: part.material_kind === 'conduit' ? Number(part.measured_meters ?? (part.unit === 'meter' ? part.quantity : 0)) : 0 }
    })
  })
}

/** The homerun wires that are not in the amounts, so that the total never looks complete without them. */
function UncountedHomeruns({ editor, onPlacePanel }) {
  const { canEdit, homeruns: live, draft, state, presentations, locateItem, editWireNetwork } = editor
  if (!draft) return null
  const { waiting, ready, guessed, meters, without, aimless, panels } = uncountedHomeruns({ draft, presentations, scale: state.record.routing_context?.pixels_per_meter })
  const homeruns = count(without.length, 'homerun has', 'homeruns have')
  const some = wires => wires.length < waiting.length ? `${wires.length} of them` : waiting.length === 1 ? 'it' : 'them'
  const first = guessed.length ? { kind: 'symbol', id: guessed[0].source_device_id } : { kind: 'wiring', id: waiting[0]?.id }
  return <>
    {waiting.length > 0 && <ProblemRow tall actions={<><Small aria-label="Show a wire to the panel" onClick={() => locateItem(first)}>Show</Small>
      {canEdit && ready.length > 0 && <Small aria-label={`Count ${count(ready.length, 'wire', 'wires')} to the panel`} onClick={() => editWireNetwork(current => acceptRoutes(current, ready.map(wire => wire.id), presentations))}>Count {ready.length < waiting.length ? ready.length : waiting.length === 1 ? 'it' : 'all'}</Small>}</>}>
      {count(waiting.length, 'wire', 'wires')} to the panel{meters > 0 && `, about ${amount(meters)} m on the plan,`} not counted yet{guessed.length > 0 && `. Confirm the panel for ${some(guessed)} first`}</ProblemRow>}
    {without.length > 0 && <ProblemRow tall={panels === 0} actions={<><Small aria-label="Show a homerun without a wire" onClick={() => locateItem({ kind: 'symbol', id: (aimless[0] || without[0]).id })}>Show</Small>{panels === 0 && canEdit && onPlacePanel && <Small onClick={onPlacePanel}>Place the panel</Small>}</>}>
      {homeruns} no wire yet. {panels === 0 ? 'Add the panel to the plan.' : aimless.length ? 'Choose the panel.' : live?.status === 'working' ? 'Working out the wire…' : 'Draw the wire to the panel.'}</ProblemRow>}
  </>
}

/** What the homeruns nobody accepted yet would add. It stands beside the total and is never part of it. */
function NotAccepted({ waiting, scaled, onScale, onMissing, onChoose }) {
  if (!waiting) return null
  const sums = Object.entries(waiting.totals)
  return <div className="flex items-start justify-between gap-3 pt-2">
    <dt className="min-w-0 font-normal">Homeruns not accepted yet<span className="block text-[15px] text-muted-foreground">{!scaled ? 'No price without a scale' : !sums.length ? 'No price yet' : waiting.incomplete ? 'Not in the total. Some of it has no price yet' : 'Not in the total'}</span>
      {!scaled ? <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={onScale}>Set the scale</LinkButton> : onMissing && waiting.incomplete ? <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={onMissing}>See what is missing</LinkButton> : !sums.length && onChoose && <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={onChoose}>Choose the wire</LinkButton>}</dt>
    <dd className="m-0 whitespace-nowrap tabular-nums">{sums.map(([currency, sum]) => <span key={currency} className="block">{money(sum, currency)}</span>)}</dd>
  </div>
}

/** What was decided about the homeruns that run beside each other. */
function SharedConduits({ entries = [] }) {
  const alone = reason => entries.filter(entry => !entry.shared && entry.reason === reason).length, own = number => `${count(number, 'homerun runs', 'homeruns run')} beside another but ${number === 1 ? 'keeps its' : 'keep their'} own conduit`
  return <>
    {entries.some(entry => entry.shared) && <Note>Homeruns share a conduit where VED’s table says the wires fit. An electrician must confirm how much current they may carry.</Note>}
    {entries.some(entry => entry.estimated) && <Note><strong className="font-semibold text-foreground">Estimated wire count.</strong> {WIRE_COUNT_CHECK}</Note>}
    {alone('too_many') > 0 && <Note>{own(alone('too_many'))}, because the wires do not fit in one.</Note>}
    {alone('no_wire') > 0 && <Note>{own(alone('no_wire'))}. Choose the wire to see if they can share one.</Note>}
    {alone('no_number') > 0 && <Note>{own(alone('no_number'))}. VED has not set how many wires fit in one.</Note>}
  </>
}

export function MaterialsList({ editor, onPrices, onDownload, onUpload, onLayoutTypes, onPlacePanel }) {
  const { studioBOM, canEdit, setSelected, setLayers, openProduct, openMaterialDefaults, openScale } = editor, planning = studioBOM?.planning
  if (!planning) return studioBOM ? <Note role="status">The material list can’t be worked out yet. Set the scale of the plan first.</Note> : <Loading label="Working out the material list…" rows={4}/>
  const rows = lines(planning), sums = Object.entries(planning.cost_summary?.currencies || {}).map(([currency, costs]) => [currency, costs.total])
  const totals = sums.length ? sums : Object.entries(planning.priced_subtotals || {}), open = Boolean(planning.cost_summary?.incomplete || planning.unpriced_items), route = rows.reduce((sum, row) => sum + row.meters, 0)
  // With a scale, only a homerun to another floor can still lack its length: something about that floor is missing.
  const scaled = editor.state?.record.routing_context?.pixels_per_meter > 0, stuck = scaled && planning.other_floors?.find(part => part.state !== 'ok')
  const answer = stuck && (() => editor.locateItem({ kind: 'symbol', id: stuck.mark_id }))
  const show = ({ kind, items }) => { setLayers(current => ({ ...current, [`${kind}s`]: true })); setSelected(items.length > 1 ? { ...items.at(-1), items } : items[0]) }
  return <>
    <UncountedHomeruns editor={editor} onPlacePanel={onPlacePanel}/>
    {(rows.length > 0 || planning.waiting_homeruns) && <dl className="m-0">
      {rows.map(row => <div key={row.key} className="flex items-start justify-between gap-3 border-b border-border py-2">
        <dt className="min-w-0 font-normal">
          {row.items.length ? <button type="button" title="Show on the plan" onClick={() => show(row)} className="cursor-pointer border-0 bg-transparent p-0 text-left text-base leading-snug text-foreground underline-offset-3 hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring">{row.name}</button> : row.name}
          {row.product && <span className="block text-[15px] wrap-anywhere text-muted-foreground">{row.product}</span>}
          <span className="block text-[15px] text-muted-foreground">{row.unscaled ? stuck ? 'No length yet. The panel is on another floor' : 'No length without a scale' : row.shared ? 'Part of the same purchase' : `${amount(row.quantity)} ${displayUnit(row.unit)}${row.place}${row.price == null ? '' : ` × ${price(row.price, row.currency)}`}`}</span>
          {row.unscaled && stuck ? <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={answer}>See what is missing</LinkButton> : row.unscaled ? <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={() => openScale('scale')}>Set the scale</LinkButton>
            : row.heights ? <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={() => openScale('heights')}>Add the heights</LinkButton>
              : row.fitting ? row.price == null && <span className="block text-[15px] text-muted-foreground">No product or price in VED’s list yet</span>
              : row.price == null && !row.shared && canEdit && row.items.length > 0 && <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={() => openProduct(row.items[0])}>Choose its price</LinkButton>}
        </dt>
        <dd className="m-0 whitespace-nowrap tabular-nums">{row.total == null ? '' : money(row.total, row.currency || 'PHP')}</dd>
      </div>)}
      {totals.map(([currency, total]) => <div key={currency} className="flex justify-between gap-3 pt-3 text-[17px] font-bold"><dt>{open ? 'Total so far' : 'Total materials'}</dt><dd className="m-0 tabular-nums">{money(total, currency)}</dd></div>)}
      <NotAccepted waiting={planning.waiting_homeruns} scaled={scaled} onMissing={answer} onScale={() => openScale('scale')} onChoose={canEdit ? () => openMaterialDefaults() : null}/>
    </dl>}
    {!rows.length && <Note>Nothing to count yet. Devices and wires on the plan show here with their price.</Note>}
    <Note>{open && rows.length > 0 && 'Some lines have no price or length yet. '}{route > 0 && `${planning.homerun_conduits?.some(entry => entry.shared) ? 'The conduits are' : 'The wiring route is'} ${amount(route)} m long. `}Amounts are estimates for planning.</Note>
    <SharedConduits entries={planning.homerun_conduits}/>
    {planning.homerun_bends > 0 && <Note>{count(planning.homerun_bends, 'turn of a homerun is', 'turns of the homeruns are')} not 90 degrees, so no elbow is counted there.</Note>}
    {planning.excluded_device_groups > 0 && <Note>This plan counts only devices of its own layout type, so {count(planning.excluded_device_groups, 'type of device is', 'types of device are')} left out. <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={onLayoutTypes}>Layout types</LinkButton></Note>}
    <div className="flex flex-wrap gap-2">
      <SmallButton className="min-h-10.5" onClick={onPrices}>{canEdit ? 'Change the prices' : 'Open the full list'}</SmallButton>
      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="sm" className="min-h-10.5 text-[15px]"><Icon name="more"/>More</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onDownload}>Download for Excel</DropdownMenuItem>
          {canEdit && <DropdownMenuItem onSelect={() => openMaterialDefaults()}>Material choices</DropdownMenuItem>}
          {canEdit && <DropdownMenuItem onSelect={onUpload}>Add the client’s price list</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => openScale('scale')}>Scale and heights</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </>
}
