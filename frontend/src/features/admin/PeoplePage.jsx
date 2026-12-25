import { useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { listProjects } from '../../api/projects.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { ListSearch, ShowMore } from '../../components/ui/list-search.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableName, TableRow } from '../../components/ui/table.jsx'
import { TabsNav } from '../../components/ui/tabs.jsx'
import { matches } from '../../lib/matches.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { getPeopleHref } from '../../routes/projectRoutes.js'
import { orderNamed } from '../../utils/listOrder.js'
import { NewMessageDialog } from '../messages/NewMessageDialog.jsx'
import { listed } from '../projects/projectSteps.js'
import { count } from './catalogWords.js'
import { NewAccounts } from './NewAccounts.jsx'
import { firstName, plansToDraw, signsIn } from './people.js'
import { AccountPanel, PersonPanel } from './PersonPanel.jsx'

const PAGE = 40
// Without the projects the people still show; only the names of their projects are missing.
const load = async signal => {
  const [accounts, requests, projects] = await Promise.all([workflowRequest('/admin/accounts', { signal }), workflowRequest('/admin/signup-requests', { signal }), listProjects({ signal }).catch(() => null)])
  const named = orderNamed(accounts, one => one.label) // Blocked people come last.
  return { accounts: [...named.filter(one => !one.disabled), ...named.filter(one => one.disabled)], requests: requests.filter(one => one.status === 'pending'), projects }
}

function PeopleTable({ people, designers, projects, lit, onOpen }) {
  return <div className="@container"><Table className="table-fixed">
    <caption className="sr-only">{designers ? 'Designers' : 'Clients'}</caption>
    <TableHeader><TableRow><TableHead className="w-[34%] @max-[700px]:w-auto">Name</TableHead><TableHead className="w-[19%] @max-[700px]:hidden">Phone</TableHead><TableHead className="w-[21%] @max-[700px]:hidden">{designers ? 'Plans to draw now' : 'Signs in with'}</TableHead><TableHead className="@max-[700px]:w-20">Projects</TableHead><TableHead className="w-20"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
    <TableBody>{people.map(person => <TableRow key={person.id} className={lit === person.id ? 'animate-lit' : undefined}>
      <TableName>{person.label}{person.disabled && <> <Badge variant="warning" className="ml-1.5">Blocked</Badge></>}<span className="block text-[15px] font-normal text-muted-foreground">{person.email || 'No email'}</span></TableName>
      <TableCell className="@max-[700px]:hidden">{person.phone_number || 'No number'}</TableCell>
      <TableCell className="@max-[700px]:hidden">{designers ? projects ? plansToDraw(person, projects) : 'Not known' : !person.username && !person.google_linked ? <Badge variant="warning">Not set up yet</Badge> : signsIn(person)}</TableCell>
      <TableCell>{person.assigned_projects}</TableCell>
      <TableCell className="text-right"><Button id={`person-${person.id}`} variant="ghost" className="px-2 underline underline-offset-3" aria-label={`Open ${person.label}`} onClick={() => onOpen(person)}>Open</Button></TableCell>
    </TableRow>)}</TableBody>
  </Table></div>
}

/** Everyone who can sign in, and who waits for an account. `tab` comes from the address; without one, new accounts go first. */
export function PeoplePage({ tab }) {
  const { data, state, retry, reload } = useLoaded(load)
  return <section aria-label="People">{state === 'ready' ? <People key={tab || 'first'} tab={tab || (data.requests.length ? 'new' : 'clients')} fixed={Boolean(tab)} data={data} reload={reload}/>
    : <><PageHeading title="People"/>{state === 'loading' ? <Loading label="Loading the people…" rows={6}/> : <Empty role="alert"><EmptyTitle>The people did not load</EmptyTitle><EmptyDescription>VED could not get the accounts.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty>}</>}</section>
}

function People({ tab: asked, fixed, data, reload }) {
  const [tab] = useState(asked) // The last new account does not close its own tab.
  const [typed, setTyped] = useState(''), [limit, setLimit] = useState(PAGE), [note, setNote] = useState(null)
  const [act, setAct] = useState(null) // { kind: 'show' | 'edit' | 'create' | 'write', person }
  const { accounts, requests, projects } = data
  const shown = fixed ? asked : tab, designers = shown === 'designers'
  const of = role => accounts.filter(one => one.role === role), admins = of('ADMIN').filter(one => !one.disabled).map(one => one.label)
  const people = of(designers ? 'DESIGNER' : 'CLIENT'), found = people.filter(one => matches({ label: `${one.label} ${one.email || ''} ${one.username || ''}` }, typed))
  const [one, many] = designers ? ['designer', 'designers'] : ['client', 'clients']
  const open = (kind, person) => { setNote(null); setAct({ kind, person }) }
  const back = act?.person && [`person-${act.person.id}`, 'person-search', 'person-create'] || 'person-create'
  async function changed(text, id) {
    await reload(); setAct(null); setNote({ id, text })
    window.dispatchEvent(new Event('ved:accounts-changed'))
  }
  return <>
    <PageHeading title="People"><Button id="person-create" variant={shown === 'new' && requests.length ? 'outline' : 'default'} onClick={() => open('create')}><Icon name="plus"/>Create an account</Button></PageHeading>
    <TabsNav label="People" current={shown} className="mb-6" items={[['clients', 'Clients', of('CLIENT').length], ['designers', 'Designers', of('DESIGNER').length], ['new', 'New accounts', requests.length]].map(([id, label, number]) => ({ id, label, href: getPeopleHref(id), count: <span className="text-[15px] font-normal text-muted-foreground tabular-nums">{number}</span> }))}/>
    <div className="animate-in duration-200 fade-in-0">
      {shown === 'new' ? <NewAccounts requests={requests} note={note?.text} onReviewed={changed}/> : <>
        {note && <Alert variant="success" className="mb-5">{note.text}</Alert>}
        {!people.length ? <Empty><EmptyTitle>No {many} yet</EmptyTitle><EmptyDescription className="mb-0">{designers ? 'Create an account for each person who draws plans.' : 'Create an account, or activate the people who register.'}</EmptyDescription></Empty> : <>
          <ListSearch id="person-search" placeholder="Name or email" value={typed} onChange={text => { setTyped(text); setLimit(PAGE) }} count={found.length === people.length ? count(people.length, one, many) : `${found.length} of ${count(people.length, one, many)}`}/>
          {found.length ? <PeopleTable people={found.slice(0, limit)} designers={designers} projects={projects} lit={note?.id} onOpen={person => open('show', person)}/>
            : <Empty><EmptyTitle>Nobody matches</EmptyTitle><EmptyDescription>Try another name or email.</EmptyDescription><Button variant="outline" onClick={() => setTyped('')}>Show all {many}</Button></Empty>}
          <ShowMore left={found.length - limit} step={PAGE} onMore={() => setLimit(limit + PAGE)}/>
        </>}
        {designers && admins.length > 0 && <p className="mt-5 mb-0 text-muted-foreground">{listed(admins)} {admins.length === 1 ? 'is the VED admin' : 'are the VED admins'}. Admin accounts cannot be changed or removed here.</p>}
      </>}
    </div>
    {act?.kind === 'show' && <PersonPanel person={act.person} projects={projects} returnTo={back} onEdit={() => open('edit', act.person)} onWrite={() => open('write', act.person)} onAllowed={saved => changed(`${saved.label} can sign in again.`, saved.id)} onRemoved={person => changed(`${person.label} was removed. Their projects, files and history are kept.`)} onClose={() => setAct(null)}/>}
    {['edit', 'create'].includes(act?.kind) && <AccountPanel person={act.person} role={designers ? 'DESIGNER' : 'CLIENT'} returnTo={back} onClose={() => setAct(null)}
      onSaved={saved => changed(!act.person ? `The account of ${saved.label} is ready. Give ${firstName(saved)} the username and the first password yourself.` : saved.disabled ? act.person.disabled ? `Saved ${saved.label}. Their sign-in is still blocked.` : `${saved.label} can no longer sign in.` : act.person.disabled ? `${saved.label} can sign in again.` : `Saved ${saved.label}. They have to sign in again.`, saved.id)}/>}
    {act?.kind === 'write' && <NewMessageDialog admin title="New message" to={{ id: act.person.id, name: act.person.label, role: act.person.role, email: act.person.email }} onClose={() => setAct(null)} onSent={() => { setAct(null); setNote({ text: `Your message to ${act.person.label} was sent.` }) }}/>}
  </>
}
