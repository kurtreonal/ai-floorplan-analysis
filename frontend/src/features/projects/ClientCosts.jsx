import { displayUnit } from '../../utils/displayUnits.js'
import { bidLines } from '../estimation/bidLines.js'
import { PDFExportButton } from '../estimation/PDFExportButton.jsx'
import { messageDay } from '../messages/messageDate.js'
import { quotationTitle } from './clientSteps.js'
import { DetailsList } from './DetailsList.jsx'
import { dayInText, money, onDay } from './projectSteps.js'
import { WIRE_COUNT_CHECK } from '../admin/catalogWords.js'

const H2 = 'm-0 text-[22px] leading-tight font-semibold tracking-[-.01em] wrap-anywhere'
const MUTED = 'block text-[15px] leading-snug font-normal text-muted-foreground'
// Captured documents from before panel audit A-14 stored metres as "9.6000".
const amount = value => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value))
const cost = (value, currency) => value == null ? 'Not priced' : money(value, currency || 'PHP')
/** The server says what is left of the budget; this only picks the words. */
const budgetWords = left => Number(left) < 0 ? 'Over your budget' : 'Under your budget'

/** Two columns that fit a phone: a name with a small line under it, and its amount. */
export function CostTable({ label, heads, rows, foot }) {
  return <table aria-label={label} className="w-full table-fixed border-collapse text-left">
    <thead><tr className="border-b border-border text-[15px] text-muted-foreground"><th scope="col" className="w-[62%] py-2.5 pr-3 font-semibold">{heads[0]}</th><th scope="col" className="py-2.5 text-right font-semibold">{heads[1]}</th></tr></thead>
    <tbody>{rows.map(({ key, name, notes = [], value }) => <tr key={key} className="border-b border-border align-middle"><th scope="row" className="py-2.75 pr-3 font-semibold wrap-anywhere">{name}{notes.filter(Boolean).map(note => <span key={note} className={MUTED}>{note}</span>)}</th><td className="py-2.75 text-right tabular-nums wrap-anywhere">{value}</td></tr>)}</tbody>
    <tfoot>{foot.filter(Boolean).map(({ name, value, total, strong }) => <tr key={name} className={total ? 'border-b border-border text-[19px]' : undefined}><th scope="row" className={`pr-3 ${total ? 'py-3.5 font-semibold' : 'py-1.75 font-normal'}`}>{name}</th><td className={`text-right tabular-nums wrap-anywhere ${total ? 'py-3.5 font-semibold' : 'py-1.75'} ${strong ? 'font-semibold' : ''}`}>{value}</td></tr>)}</tfoot>
  </table>
}

function materialRow(item, index, currency) {
  // Bought together with another item, so it has no amount of its own.
  const shared = item.quantity != null && Number(item.quantity) === 0 && item.cost != null && Number(item.cost) === 0
  const price = item.unit_price == null ? 'no price yet' : `${money(item.unit_price, item.currency || currency || 'PHP')} ${item.unit === 'meter' ? 'a meter' : 'each'}`
  // "Conduit — product not chosen" is one name on the server.
  const [name, about] = item.name.split(' — ')
  return { key: index, name, value: shared ? 'Included' : cost(item.cost, item.currency || currency),
    notes: [about && about[0].toUpperCase() + about.slice(1), [item.brand, item.item_number].filter(Boolean).join(', '), shared ? 'Included in shared purchase' : item.quantity == null ? `Not measured, ${price}` : `${amount(item.quantity)} ${displayUnit(item.unit)}, ${price}`] }
}

/** The list itself: the Client and the Admin who approves the plan read the same one. `foot`: more lines under the total. */
export function MaterialTable({ estimate, label = 'Materials and cost', foot = [] }) {
  const totals = Object.entries(estimate.totals || (estimate.currency && estimate.total != null ? { [estimate.currency]: estimate.total } : {}))
  const name = estimate.incomplete ? 'Priced so far' : 'Total materials'
  return <CostTable label={label} heads={['Material', 'Amount']} rows={estimate.items.map((item, index) => materialRow(item, index, estimate.currency))} foot={[
    ...(totals.length ? totals.map(([currency, total]) => ({ name: totals.length > 1 ? `${name}, ${currency}` : name, value: money(total, currency), total: true })) : [{ name, value: 'Not priced yet', total: true }]),
    ...foot]}/>
}

/** Every material of the approved plan, as VED captured it that day. */
export function MaterialCosts({ publication, project }) {
  const { estimate, decision } = publication, budget = estimate.budget_comparison
  return <section aria-labelledby="cost-title" className="min-w-0">
    <div className="flex min-h-11 items-center"><h2 id="cost-title" className={H2}>Materials and cost</h2></div>
    <MaterialTable estimate={estimate} foot={[
      budget?.allocated_budget != null && { name: 'Your budget', value: money(budget.allocated_budget, budget.currency || 'PHP') },
      // While prices are missing, only "over" is certain.
      budget?.remaining != null && (!estimate.incomplete || Number(budget.remaining) < 0) && { name: budgetWords(budget.remaining), value: money(Math.abs(Number(budget.remaining)), budget.currency || 'PHP'), strong: true },
    ]}/>
    {estimate.incomplete && <p className="mt-3.5 mb-0 leading-normal">Some items still need measurements or prices, so the total can change. If it does, VED asks for your decision again.</p>}
    {estimate.conduit_fill_estimated && <p className="mt-3.5 mb-0 leading-normal">The number of wires in one conduit is an estimate. {WIRE_COUNT_CHECK}</p>}
    <p className="mt-3.5 mb-3.5 leading-normal">The final bid adds labor and other charges.</p>
    <PDFExportButton project={project} estimate={estimate} decision={decision} subject="Approved project bill of materials" label="Download the list as PDF"/>
  </section>
}

/** The amounts of the final bid, from the server's own summary. */
export function BidCosts({ bid, quotation, agreed, project, publication, approvedAt }) {
  const lines = bidLines(bid), budget = project.allocated_budget, total = lines?.binding ? lines.total : quotation.amount
  const estimate = publication?.estimate
  const rows = !lines?.binding ? [{ key: 'scope', name: quotation.scope_summary, value: money(quotation.amount, quotation.currency) }] : [
    { key: 'materials', name: 'Materials', notes: [approvedAt && `The list you approved ${onDay(approvedAt)}`], value: money(bid.material_total, bid.currency) },
    ...lines.lines.map(([name, value]) => ({ key: name, name, value: money(value, lines.currency) })),
  ]
  return <section aria-labelledby="bid-title" className="min-w-0">
    <h2 id="bid-title" className={H2}>The final bid</h2>
    <CostTable label="Final bid" heads={['Part', 'Amount']} rows={rows} foot={[
      { name: 'Final bid total', value: money(total, quotation.currency), total: true },
      agreed && { name: `${quotationTitle(agreed)}, agreed ${dayInText(agreed.decision.decided_at)}`, value: money(agreed.amount, agreed.currency) },
      budget != null && { name: 'Your budget', value: money(budget) },
    ]}/>
    {budget != null && quotation.currency === 'PHP' && <p className="mt-3.5 mb-0 font-semibold">{Number(total) > Number(budget) ? 'The final bid is over your budget.' : 'The final bid is within your budget.'}</p>}
    {quotation.valid_until && <p className="mt-1.5 mb-0">Valid until {messageDay(`${quotation.valid_until}T00:00:00`)}.</p>}
    {estimate && lines?.binding && <div className="mt-3.5"><PDFExportButton project={project} estimate={estimate} bid={bid} decision={publication.decision} subject="Approved project cost estimate" label="Download the costs as PDF"/></div>}
  </section>
}

/** One quotation in full: its price first. */
export function QuotationCosts({ quotation, budget, children }) {
  const early = !quotation.final_bid
  return <section aria-label={quotationTitle(quotation)} className="min-w-0">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><h2 className={H2}>{quotationTitle(quotation)}</h2>{children}</div>
    <p className="mt-1.5 mb-0 text-[40px] leading-tight font-bold tracking-[-.022em] tabular-nums wrap-anywhere">{money(quotation.amount, quotation.currency)}</p>
    <DetailsList className="mt-2.5" items={[['Covers', <span className="whitespace-pre-line">{quotation.scope_summary}</span>], ['Valid until', quotation.valid_until && messageDay(`${quotation.valid_until}T00:00:00`)],
      ['Your budget', budget != null && `${money(budget)}${quotation.currency === 'PHP' ? Number(quotation.amount) > Number(budget) ? '. The price is over it.' : '. The price is within it.' : ''}`], ['Your reason', quotation.decision?.reason]]}/>
    {early && <p className="mt-3.5 mb-0 leading-normal text-muted-foreground">This is the price before the final bid. The final bid comes after you approve the plan.</p>}
  </section>
}
