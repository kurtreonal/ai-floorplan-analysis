import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx'
import { clearNote, readNote } from '../../lib/leftNote.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { LoadProblem } from './HomePage.jsx'
import { ProjectTable } from './ProjectTable.jsx'
import { loadRows, ROW_TABS } from './workRows.js'

const text = value => String(value || '').toLowerCase()

/** An old link to the projects of one client opens the list with that client's name in the search. */
const clientName = (filter, rows) => filter?.startsWith('name:') ? filter.slice(5) : filter ? rows.find(row => `id:${row.project.client_id}` === filter)?.client || '' : ''

function Loading() {
  return <div role="status" className="flex flex-col gap-6"><span className="sr-only">Loading projects…</span><Skeleton className="h-9"/><Skeleton className="h-11 w-95 max-w-full"/>{[1, 2, 3, 4, 5].map(line => <Skeleton key={line} className="h-10"/>)}</div>
}

/** Every project of an Admin or a Designer, by who has to act. */
export function ProjectsPage({ role, clientFilter = null }) {
  const admin = role === 'ADMIN'
  const load = useCallback(signal => loadRows(role, signal), [role])
  const { data: rows, state, retry } = useLoaded(load)
  const [tab, setTab] = useState('all'), [typed, setTyped] = useState(null), search = useRef(null)
  const [note] = useState(readNote)
  useEffect(clearNote, [])

  const query = typed ?? clientName(clientFilter, rows || []), words = text(query).trim()
  const inTab = (id, row) => id === 'all' || row.group === id
  const found = (rows || []).filter(row => inTab(tab, row) && [row.name, row.client, row.designer, row.project.location].some(value => text(value).includes(words)))
  const showAll = () => { setTab('all'); setTyped(''); search.current?.focus() }

  return <div className="max-w-[1080px]">
    <PageHeading title="Projects" intro={admin ? undefined : 'The projects VED assigned to you.'}>{admin && <Button asChild><a href="#/app/projects/new"><Icon name="plus"/>New project</a></Button>}</PageHeading>
    {note && <Alert variant="success" className="mb-5">{note}</Alert>}
    {state === 'loading' ? <Loading/> : state === 'error' ? <LoadProblem onRetry={retry}/>
      : !rows.length ? <Empty><EmptyTitle>No projects yet</EmptyTitle><EmptyDescription className="mb-0">{admin ? 'They appear here when a client sends a request, or when you create one.' : 'They appear here when VED gives you one.'}</EmptyDescription></Empty>
        : <Tabs value={tab} onValueChange={setTab}>
          <TabsList aria-label="Filter the projects">{ROW_TABS[admin ? 'ADMIN' : 'DESIGNER'].map(([id, label]) => <TabsTrigger key={id} value={id} className="inline-flex items-center gap-2 whitespace-nowrap">{label}<span className="font-normal text-muted-foreground">{rows.filter(row => inTab(id, row)).length}</span></TabsTrigger>)}</TabsList>
          <TabsContent value={tab} className="pt-5.5">
            <div className="mb-3 flex flex-wrap items-end gap-x-4.5 gap-y-1">
              <FormField label="Search" className="w-full max-w-95">{props => <Input ref={search} type="search" autoComplete="off" placeholder={admin ? 'Project, client or designer' : 'Project or client'} value={query} onChange={event => setTyped(event.target.value)} {...props}/>}</FormField>
              <p role="status" className="m-0 pb-2.5 text-muted-foreground">{words && `${found.length} ${found.length === 1 ? 'project' : 'projects'} found`}</p>
            </div>
            {found.length > 0 ? <ProjectTable rows={found} caption="Projects" designers={admin}/>
              : <Empty className="mt-4"><EmptyTitle>No project matches</EmptyTitle><EmptyDescription>{words ? 'Try another word, or look in all projects.' : 'No project is here now.'}</EmptyDescription><Button variant="outline" onClick={showAll}>Show all projects</Button></Empty>}
          </TabsContent>
        </Tabs>}
  </div>
}
