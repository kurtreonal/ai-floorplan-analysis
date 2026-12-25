import { legendDescription } from '../../../api/legendChoices.js'
import { displayUnit } from '../../../utils/displayUnits.js'
import { orderNamed } from '../../../utils/listOrder.js'
import { Button } from '../../../components/ui/button.jsx'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../components/ui/dropdown-menu.jsx'
import { Icon } from '../../../components/ui/icon.jsx'
import { Loading } from '../../../components/ui/loading.jsx'
import { count, price } from '../../admin/catalogWords.js'
import { money } from '../../projects/projectSteps.js'
import { Note, SmallButton } from './CardParts.jsx'
import { LinkButton } from './pills.jsx'

const amount = value => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value))
const PART = { wire: 'Wire', conduit: 'Conduit' }
/** The server names a group of wires after the place they run along: “Wiring paths — Ceiling”. */
const PLACE = { Ceiling: 'in the ceiling', 'Under floor': 'under the floor' }
const placeOf = ({ name }) => [PLACE[name.split(' — ')[1]], name.startsWith('Estimated connections') && 'estimated'].filter(Boolean).map(word => `, ${word}`).join('')

/** One line for every material: what it is, how much of it, and what it costs. */
function lines(planning) {
  return orderNamed(planning.display_groups || []).flatMap(group => {
    const kind = group.kind === 'device' ? 'symbol' : 'wiring', items = (group.members || []).map(member => ({ kind, id: member.id }))
    return group.components.map((part, index) => {
      const product = part.client_product_name || part.material_name, name = kind === 'symbol' ? legendDescription(group.name) : PART[part.material_kind] || legendDescription(group.name)
      return { key: `${group.key}:${index}`, kind, items, name, product: product && product !== name ? product : '', quantity: Number(part.quantity), unit: part.unit, place: kind === 'wiring' ? placeOf(group) : '', price: part.unit_price, currency: part.currency, total: part.line_total,
        unscaled: part.unit === 'source pixel', shared: Boolean(part.shared_purchase) && Number(part.quantity) === 0, heights: index === 0 && part.missing_vertical_inputs?.length > 0, meters: part.material_kind === 'conduit' ? Number(part.measured_meters ?? (part.unit === 'meter' ? part.quantity : 0)) : 0 }
    })
  })
}

export function MaterialsList({ editor, onPrices, onDownload, onUpload, onLayoutTypes }) {
  const { studioBOM, canEdit, setSelected, setLayers, openProduct, openMaterialDefaults, openScale } = editor, planning = studioBOM?.planning
  if (!planning) return studioBOM ? <Note role="status">The material list can’t be worked out yet. Set the scale of the plan first.</Note> : <Loading label="Working out the material list…" rows={4}/>
  const rows = lines(planning), sums = Object.entries(planning.cost_summary?.currencies || {}).map(([currency, costs]) => [currency, costs.total])
  const totals = sums.length ? sums : Object.entries(planning.priced_subtotals || {}), open = Boolean(planning.cost_summary?.incomplete || planning.unpriced_items), route = rows.reduce((sum, row) => sum + row.meters, 0)
  const show = ({ kind, items }) => { setLayers(current => ({ ...current, [`${kind}s`]: true })); setSelected(items.length > 1 ? { ...items.at(-1), items } : items[0]) }
  return <>
    {rows.length > 0 && <dl className="m-0">
      {rows.map(row => <div key={row.key} className="flex items-start justify-between gap-3 border-b border-border py-2">
        <dt className="min-w-0 font-normal">
          {row.items.length ? <button type="button" title="Show on the plan" onClick={() => show(row)} className="cursor-pointer border-0 bg-transparent p-0 text-left text-base leading-snug text-foreground underline-offset-3 hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring">{row.name}</button> : row.name}
          {row.product && <span className="block text-[15px] wrap-anywhere text-muted-foreground">{row.product}</span>}
          <span className="block text-[15px] text-muted-foreground">{row.unscaled ? 'No length without a scale' : row.shared ? 'Part of the same purchase' : `${amount(row.quantity)} ${displayUnit(row.unit)}${row.place}${row.price == null ? '' : ` × ${price(row.price, row.currency)}`}`}</span>
          {row.unscaled ? <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={() => openScale('scale')}>Set the scale</LinkButton>
            : row.heights ? <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={() => openScale('heights')}>Add the heights</LinkButton>
              : row.price == null && !row.shared && canEdit && row.items.length > 0 && <LinkButton className="-ml-1.5 min-h-7 text-[15px]" onClick={() => openProduct(row.items[0])}>Choose its price</LinkButton>}
        </dt>
        <dd className="m-0 whitespace-nowrap tabular-nums">{row.total == null ? '' : money(row.total, row.currency || 'PHP')}</dd>
      </div>)}
      {totals.map(([currency, total]) => <div key={currency} className="flex justify-between gap-3 pt-3 text-[17px] font-bold"><dt>{open ? 'Total so far' : 'Total materials'}</dt><dd className="m-0 tabular-nums">{money(total, currency)}</dd></div>)}
    </dl>}
    {!rows.length && <Note>Nothing to count yet. Devices and wires on the plan show here with their price.</Note>}
    <Note>{open && rows.length > 0 && 'Some lines have no price or length yet. '}{route > 0 && `The wiring route is ${amount(route)} m long. `}Amounts are estimates for planning.</Note>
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
