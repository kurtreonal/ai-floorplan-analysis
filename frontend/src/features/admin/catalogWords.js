// How prices and materials are written and read on the Admin's catalog pages.
export const CURRENCIES = [['PHP', 'Philippine peso'], ['USD', 'US dollar']]
export const count = (number, one, many) => `${number.toLocaleString('en-PH')} ${number === 1 ? one : many}`

/** A price as it is stored: up to four decimals, never rounded. */
export const price = (amount, currency) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: currency || 'PHP', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(amount))

/** A typed price as the server takes it, for example "1,185.50" as "1185.50". Null when it is not a price. */
export function readPrice(typed) {
  const text = typed.replace(/[₱$,\s]/g, '')
  return /^\d{1,12}(\.\d{1,4})?$/.test(text) ? text : null
}
export const PRICE_ERROR = 'Enter the price in numbers, for example 185.00.'

/** Said wherever a wire count is used that no electrician has checked. */
export const WIRE_COUNT_CHECK = 'An electrician must check how many wires may go in one conduit.'
