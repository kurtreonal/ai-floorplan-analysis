// The three rates of a final bid. The server works out every real bid; `exampleBid` only shows what the typed rates do.
export const RATES = [
  { key: 'labor_rate_per_square_meter', label: 'Labor for each square meter, in pesos', hint: 'Multiplied by the floor area.', max: 9999999999.99 },
  { key: 'extra_charge_percent', label: 'Extra charges, in percent', hint: 'A part of the materials. Clients can see this percent.', max: 100 },
  { key: 'markup_percent', label: 'Markup, in percent', hint: 'Added to materials, extra charges and labor together.', max: 1000 },
]

/** What someone typed, as the server takes it: null when empty, undefined when it is not a rate. */
export function readRate(typed, max) {
  const text = typed.trim().replaceAll(',', '')
  if (!text) return null
  return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) <= max ? text : undefined
}

export const EXAMPLE = { materials: 100000, area: 100 }
const cents = amount => Math.round((amount + Number.EPSILON) * 100) / 100
/** The same steps as a real final bid, for a made-up project. */
export function exampleBid({ labor_rate_per_square_meter: labor, extra_charge_percent: extra, markup_percent: markup }, { materials, area } = EXAMPLE) {
  const charges = cents(materials * Number(extra) / 100), work = cents(Number(labor) * area), added = cents((materials + charges + work) * Number(markup) / 100)
  return { materials, charges, work, added, total: cents(materials + charges + work + added) }
}
