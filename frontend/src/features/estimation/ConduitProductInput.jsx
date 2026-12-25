import { Combobox } from '../../components/ui/combobox.jsx'
import { priceOf } from './materialWords.js'

const nameOf = product => `${product.brand ? `${product.brand} · ` : ''}${product.name.replace(/^EMT pipe/i, 'EMT tubing')}`
const fraction = text => text.includes('/') ? Number(text.split('/')[0]) / Number(text.split('/')[1]) : Number(text)
/** A typed size counts as a size: 1/2 does not find 1-1/2. */
function fits(option, typed) {
  const query = typed.trim().toLowerCase(), size = query.match(/(?:^|\s)(\d+(?:-\d+\/\d+|\/\d+|\.\d+)?)["”]?(?=\s|$)/)?.[1]
  const inches = size ? size.includes('-') ? Number(size.split('-')[0]) + fraction(size.split('-')[1]) : fraction(size) : null
  const words = query.split(/\s+/).filter(word => word.replace(/["”]/g, '') !== size)
  return (inches == null || option.inches == null || option.inches === inches) && words.every(word => option.label.toLowerCase().includes(word))
}

export function ConduitProductInput({ products, ...props }) {
  return <Combobox placeholder="Type a size or a brand" match={fits} options={products.map(product => ({ id: String(product.id), label: nameOf(product), description: priceOf(product), inches: product.nominal_inches }))} {...props}/>
}
