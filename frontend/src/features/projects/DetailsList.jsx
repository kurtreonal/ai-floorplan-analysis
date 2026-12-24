import { cn } from '../../lib/utils.js'

/** Labels beside their values, one line each. Empty values are left out. */
export function DetailsList({ items, className }) {
  return <dl className={cn('m-0 grid grid-cols-[minmax(90px,150px)_minmax(0,1fr)]', className)}>{items.filter(([, value]) => value != null && value !== '').map(([label, value]) => <div key={label} className="col-span-2 grid grid-cols-subgrid gap-x-4 border-b border-border py-2.5"><dt className="text-muted-foreground">{label}</dt><dd className="m-0 wrap-anywhere">{value}</dd></div>)}</dl>
}
