// JavaScript adaptation of shadcn/ui Table (MIT). A wide table scrolls inside its own box.
import { cn } from '../../lib/utils.js'

export function Table({ className, ...props }) {
  return <div data-slot="table-container" className="relative w-full overflow-x-auto"><table data-slot="table" className={cn('w-full border-collapse text-left text-base', className)} {...props} /></div>
}
export function TableHeader(props) { return <thead {...props} /> }
export function TableBody(props) { return <tbody {...props} /> }
export function TableRow({ className, ...props }) { return <tr className={cn('border-b border-border', className)} {...props} /> }
export function TableHead({ className, ...props }) { return <th scope="col" className={cn('px-2 py-2.5 text-left align-bottom text-sm font-semibold text-muted-foreground first:pl-0 last:pr-0', className)} {...props} /> }
export function TableCell({ className, ...props }) { return <td className={cn('px-2 py-3 align-middle first:pl-0 last:pr-0', className)} {...props} /> }
/** What a line is about: its first cell. */
export function TableName({ className, ...props }) { return <th scope="row" className={cn('py-3 pr-4 pl-2 first:pl-0 text-left align-middle font-semibold wrap-anywhere', className)} {...props} /> }
