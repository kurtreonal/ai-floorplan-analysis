import { money } from './projectSteps.js'

/** The project's budget next to the cost of the plan. */
export function ProjectBudgetSummary({ comparison }) {
  if (!comparison) return null
  const cost = comparison.estimated_total, over = comparison.status === 'over_budget', partly = comparison.incomplete
  const facts = [
    ['Budget', money(comparison.allocated_budget)],
    [partly ? 'Cost so far' : 'Cost of the plan', cost == null ? comparison.status === 'currency_mismatch' ? 'In another currency' : 'Not known yet' : money(cost)],
    cost != null && [over ? 'Over the budget by' : partly ? 'Left so far' : 'Left', money(over ? comparison.over_budget : comparison.remaining)],
  ].filter(Boolean)
  return <section className="py-4" aria-label="Budget comparison">
    <dl className="m-0 flex flex-wrap gap-x-7 gap-y-3.5">{facts.map(([name, value]) => <div key={name} className="grid gap-1"><dt className="text-[15px] text-muted-foreground">{name}</dt><dd className="m-0 text-lg font-semibold">{value}</dd></div>)}</dl>
    {partly && <p className="mt-2 mb-0 text-[15px] text-muted-foreground">Only the items that have a price are counted.</p>}
  </section>
}
