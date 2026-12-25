import { useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { listProjects } from '../../api/projects.js'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { ListSearch, ShowMore } from '../../components/ui/list-search.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table.jsx'
import { matches } from '../../lib/matches.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { messageTime } from '../messages/messageDate.js'
import { count } from './catalogWords.js'
import { SettingsHeading } from './SettingsHeading.jsx'

const PAGE = 40, NEWEST = 200 // The server gives the newest 200.
const PLACES = { user: 'People', legend: 'Symbol legends', contact: 'Messages', workspace_reset: 'Workspace data', process_terms: 'Process and terms', placement_rules: 'Shared defaults', review: 'Reviews', labelling_set: 'Symbol labelling', labelling_page: 'Symbol labelling', floor_plan: 'Floor plans' }
const load = async signal => {
  const [rows, projects] = await Promise.all([workflowRequest('/admin/activity', { signal }), listProjects({ signal }).catch(() => [])])
  const names = new Map(projects.map(project => [project.id, project.name])), words = text => text.replaceAll('_', ' ').toLowerCase().replace(/^./, first => first.toUpperCase()).replace(/\b(bom|cctv)\b/gi, word => word.toUpperCase())
  return rows.map(row => { const project = row.target_type === 'project'; return { id: row.id, when: messageTime(row.created_at), action: words(row.action), summary: row.summary, who: row.actor_name || 'VED user',
    href: project && names.has(row.target_id) ? getProjectHref(row.target_id) : null, where: project ? names.get(row.target_id) || 'A project that left the list' : PLACES[row.target_type] || words(row.target_type) } })
}

/** Who changed what, newest first. */
export function AdminActivity() {
  const { data: rows, state, retry, reload } = useLoaded(load)
  const [typed, setTyped] = useState(''), [limit, setLimit] = useState(PAGE), [busy, setBusy] = useState(false)
  const found = (rows || []).filter(row => matches({ label: `${row.when} ${row.action} ${row.summary}`, description: row.where, group: row.who }, typed))
  const refresh = async () => { setBusy(true); await reload(); setBusy(false) }
  return <section aria-labelledby="settings-title">
    <SettingsHeading title="Activity log" intro="What people changed, the newest first. Projects keep their own history too."/>
    {state === 'loading' ? <Loading label="Loading the activity log…" rows={6}/> : state === 'error' ? <Empty role="alert"><EmptyTitle>The log did not load</EmptyTitle><EmptyDescription>VED could not get it.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty>
      : !rows.length ? <Empty><EmptyTitle>Nothing happened yet</EmptyTitle><EmptyDescription className="mb-0">Changes to projects, people and settings show here.</EmptyDescription></Empty> : <>
        <ListSearch id="activity-search" placeholder="Action, project or person" value={typed} onChange={text => { setTyped(text); setLimit(PAGE) }} count={typed.trim() ? `${found.length} of ${count(rows.length, 'change', 'changes')}` : rows.length === NEWEST ? `The newest ${NEWEST} changes` : count(rows.length, 'change', 'changes')}
          end={<Button variant="outline" disabled={busy} onClick={refresh}>{busy ? 'Refreshing…' : 'Refresh'}</Button>}/>
        {!found.length ? <Empty><EmptyTitle>Nothing matches</EmptyTitle><EmptyDescription>Try another word.</EmptyDescription><Button variant="outline" onClick={() => setTyped('')}>Show the whole log</Button></Empty> : <div className="@container"><Table className="table-fixed">
          <caption className="sr-only">Changes, the newest first</caption>
          <TableHeader><TableRow><TableHead className="w-46 @max-[760px]:hidden">When</TableHead><TableHead className="@max-[760px]:pl-0">Action</TableHead><TableHead className="w-[22%] @max-[760px]:hidden">Where</TableHead><TableHead className="w-[18%] @max-[760px]:hidden">Who</TableHead></TableRow></TableHeader>
          <TableBody>{found.slice(0, limit).map(row => { const place = row.href ? <a href={row.href} className="text-foreground underline underline-offset-3">{row.where}</a> : row.where; return <TableRow key={row.id} className="align-top">
            <TableCell className="align-top @max-[760px]:hidden">{row.when}</TableCell>
            <TableCell className="align-top wrap-anywhere @max-[760px]:pl-0"><strong className="block font-semibold">{row.action}</strong><span className="text-muted-foreground">{row.summary}</span><span className="mt-1 hidden text-[15px] @max-[760px]:block">{row.when}. {place}, by {row.who}</span></TableCell>
            <TableCell className="align-top wrap-anywhere @max-[760px]:hidden">{place}</TableCell><TableCell className="align-top wrap-anywhere @max-[760px]:hidden">{row.who}</TableCell>
          </TableRow> })}</TableBody>
        </Table></div>}
        <ShowMore left={found.length - limit} step={PAGE} onMore={() => setLimit(limit + PAGE)}/>
      </>}
  </section>
}
