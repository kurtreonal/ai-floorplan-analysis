import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table.jsx'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { StageBars } from './StageBars.jsx'
import { waitingLine } from './workRows.js'

const LINK = 'font-semibold text-foreground underline underline-offset-3 wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'

export function ProjectLink({ row }) { return <a href={getProjectHref(row.id)} className={LINK}>{row.name}</a> }

/** Projects with their stage and who they wait for. A phone keeps two columns; the rest is under the name.
 *  Beside the tasks the designer is left out, and across a big screen there is room for the location. */
export function ProjectTable({ rows, caption, designers = false }) {
  return <div className="@container"><Table className="min-w-170 table-fixed phone:min-w-0">
    <caption className="sr-only">{caption}</caption>
    <TableHeader><TableRow>
      <TableHead className="w-[23%] @min-[1240px]:w-[21%] phone:w-[68%]">Project</TableHead><TableHead className="phone:hidden">Client</TableHead><TableHead className="hidden @min-[1240px]:table-cell">Location</TableHead>{designers && <TableHead className="@max-[860px]:hidden">Designer</TableHead>}
      <TableHead className="w-[21%] @max-[860px]:w-[27%] @min-[1240px]:w-[15%] phone:w-[32%]">Stage</TableHead><TableHead className="w-[23%] @min-[1240px]:w-[21%] phone:hidden">Waiting for</TableHead>
    </TableRow></TableHeader>
    <TableBody>{rows.map(row => <TableRow key={row.id}>
      <th scope="row" className="py-3 pr-2 text-left align-middle font-normal"><ProjectLink row={row}/><span className="hidden text-[15px] text-muted-foreground phone:block">{row.client}</span><span className="hidden text-[15px] text-muted-foreground phone:block">{waitingLine(row)}</span></th>
      <TableCell className="wrap-anywhere phone:hidden">{row.client}</TableCell><TableCell className="hidden wrap-anywhere @min-[1240px]:table-cell">{row.project.location}</TableCell>{designers && <TableCell className="wrap-anywhere @max-[860px]:hidden">{row.designer || 'Not assigned'}</TableCell>}
      <TableCell><StageBars at={row.at} step={row.step} className="phone:flex-col phone:items-start phone:gap-1.5"/></TableCell>
      <TableCell className="phone:hidden"><span className={row.group === 'you' ? 'block font-semibold' : 'block'}>{row.who}</span><span className="block text-[15px] text-muted-foreground">{row.what}</span></TableCell>
    </TableRow>)}</TableBody>
  </Table></div>
}
