// How products and their prices are written in the forms that choose them.
import { money } from '../projects/projectSteps.js'

export const unitWord = unit => String(unit || 'piece').replace(/\b(?:meters?|metres?)\b/gi, 'm')
export const priceOf = product => product?.unit_price == null ? 'No price yet' : `${money(product.unit_price, product.currency || 'PHP')} per ${unitWord(product.unit)}`
/** Sold as single wires, so several lie side by side on one path. A cable has them inside. */
export const isSingleWire = product => /\b(?:THHN|THW|single[ -]?core|single conductor)\b/i.test(product?.name || '')
const brandOf = product => product.brand || 'No brand'
/** Choices for a search field, brand by brand. */
export const byBrand = products => [...products].sort((one, other) => brandOf(one).localeCompare(brandOf(other))).map(product => ({ id: String(product.id), label: product.name, description: priceOf(product), group: brandOf(product) }))
