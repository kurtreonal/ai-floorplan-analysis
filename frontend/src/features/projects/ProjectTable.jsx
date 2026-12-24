import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table.jsx'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { StageBars } from './StageBars.jsx'
import { waitingLine } from './workRows.js'

const LINK = 'font-semibold text-foreground underline underline-offset-3 wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'

export function ProjectLink({ row }) { return <a href={getProjectHref(row.id)} className={LINK}>{row.name}</a> }

/** Projects with their stage and who they wait for. A phone keeps two columns; the rest is under the name. */
export function ProjectTable({ rows, caption, designers = false }) {
  return <Table className="min-w-200 table-fixed phone:min-w-0">
    <caption className="sr-only">{caption}</caption>
    <TableHeader><TableRow>
      <TableHead className="w-[23%] phone:w-[56%]">Project</TableHead><TableHead className="phone:hidden">Client</TableHead>{designers && <TableHead className="phone:hidden">Designer</TableHead>}
      <TableHead className="w-[21%] phone:w-[44%]">Stage</TableHead><TableHead className="w-[23%] phone:hidden">Waiting for</TableHead>
    </TableRow></TableHeader>
    <TableBody>{rows.map(row => <TableRow key={row.id}>
      <th scope="row" className="py-3 pr-2 text-left align-middle font-normal"><ProjectLink row={row}/><span className="hidden text-[15px] text-muted-foreground phone:block">{row.client}</span><span className="hidden text-[15px] text-muted-foreground phone:block">{waitingLine(row)}</span></th>
      <TableCell className="wrap-anywhere phone:hidden">{row.client}</TableCell>{designers && <TableCell className="wrap-anywhere phone:hidden">{row.designer || 'Not assigned'}</TableCell>}
      <TableCell><StageBars at={row.at} step={row.step}/></TableCell>
      <TableCell className="phone:hidden"><span className={row.group === 'you' ? 'block font-semibold' : 'block'}>{row.who}</span><span className="block text-[15px] text-muted-foreground">{row.what}</span></TableCell>
    </TableRow>)}</TableBody>
  </Table>
}
