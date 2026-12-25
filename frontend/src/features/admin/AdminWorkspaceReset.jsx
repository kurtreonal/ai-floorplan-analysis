import { useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { useSend } from '../../lib/useSend.js'
import { listed } from '../projects/projectSteps.js'
import { count } from './catalogWords.js'
import { SettingsHeading } from './SettingsHeading.jsx'

const RESET = '/admin/workspace-reset', PHRASE = 'RESET WORKSPACE ACCESS'
const active = phase => ['pending', 'executing', 'cleaning', 'recovery_required'].includes(phase)

/** What a reset does with this workspace, in numbers. */
function facts({ counts, designers }) {
  const others = Math.max(0, designers.length - 1), clients = Math.max(0, counts.accounts - counts.admins - designers.length), admins = Math.max(0, counts.admins - 1)
  const closed = [clients && count(clients, 'client', 'clients'), others && count(others, 'designer', 'designers'), admins && count(admins, 'other admin', 'other admins')].filter(Boolean)
  return [['Moved out of the lists', counts.projects ? `All ${count(counts.projects, 'project', 'projects')}`.replace('All 1 project', '1 project') : 'No projects'], ['Accounts that stay', 'Yours and one designer'], ['Accounts that are deleted', closed.length ? listed(closed) : 'None'],
    ['Kept', 'Files, plans, material lists, estimates, prices, assemblies, legends and settings']]
}

/** Clears the project lists and closes accounts, five minutes after an Admin asked for it. */
export function AdminWorkspaceReset() {
  const [state, setState] = useState(null), [asking, setAsking] = useState(null) // asking: { designer, typed, request }
  const [clock, setClock] = useState(() => ({ server: Date.now(), received: Date.now() })), [tick, setTick] = useState(() => Date.now())
  const last = useRef(null), { busy, error, setError, run } = useSend()

  function receive(value) {
    setState(current => ({ ...current, ...value })); setClock({ server: Date.parse(value.server_time), received: Date.now() })
    if (last.current && last.current !== 'completed' && value.phase === 'completed') window.dispatchEvent(new Event('ved:accounts-changed'))
    last.current = value.phase
  }
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller
    const ask = path => workflowRequest(path, { signal }).then(value => { if (!signal.aborted) receive(value) }).catch(failure => { if (!signal.aborted) setError(failure.message) })
    ask(RESET)
    const timer = window.setInterval(() => { if (!document.hidden) ask(`${RESET}/status`) }, 5000), seconds = window.setInterval(() => setTick(Date.now()), 1000)
    return () => { controller.abort(); window.clearInterval(timer); window.clearInterval(seconds) }
  }, [setError])

  // Ask for the newest numbers first: the reset refuses when something changed since.
  const open = () => run(async () => {
    const value = await workflowRequest(RESET)
    receive(value); setAsking({ designer: value.designers.length === 1 ? String(value.designers[0].id) : '', typed: '', request: crypto.randomUUID() })
  })
  const start = () => run(async () => {
    receive(await workflowRequest(RESET, { method: 'POST', body: { confirmation: asking.typed, expected_fingerprint: state.fingerprint, request_id: asking.request, keep_admin_id: state.suggested_admin_id, keep_designer_id: Number(asking.designer) } }))
    setAsking(null)
  })
  const cancel = () => run(async () => receive(await workflowRequest(`${RESET}/${state.id}/cancel`, { method: 'POST' })))
  const left = state?.due_at ? Math.max(0, Math.ceil((Date.parse(state.due_at) - (clock.server + tick - clock.received)) / 1000)) : 0
  const admin = state?.administrators?.find(one => one.id === state.suggested_admin_id)

  return <section aria-labelledby="settings-title">
    <SettingsHeading title="Workspace data" intro="A reset clears the project lists and closes accounts."/>
    {error && !asking && <Alert variant="destructive" className="mb-5">{error}</Alert>}
    {!state?.counts ? !error && <Loading label="Loading the workspace data…" rows={4}/> : active(state.phase) ? <div className="max-w-180 animate-in rounded-xl bg-warning-soft p-6 duration-200 fade-in-0 phone:p-4.5">
      <h3 className="m-0 text-[21px] leading-tight font-semibold tabular-nums">{state.phase === 'pending' ? `The reset starts in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'The reset is running'}</h3>
      <p className="mt-2 mb-0 leading-normal">{state.phase === 'pending' ? 'You can still cancel it. Nobody can change anything until then, and the time goes on when you close this page.' : 'VED saves a copy of the database first. Project files are kept.'}</p>
      {state.phase === 'pending' && <Button variant="outline" className="mt-5" disabled={busy} onClick={cancel}>{busy ? 'Cancelling…' : 'Cancel the reset'}</Button>}
    </div> : <>
      <div className="flex flex-col gap-3 not-empty:mb-5">
        {state.phase === 'completed' && <Alert variant="success">The reset is done. The projects left the lists, and only the accounts you kept can sign in.</Alert>}
        {state.phase === 'cancelled' && <Alert variant="success">The reset was cancelled. Nothing changed.</Alert>}
        {state.phase === 'failed' && <Alert variant="destructive">{state.detail || 'The last reset failed. Nothing was lost.'}</Alert>}
      </div>
      <dl className="m-0 max-w-180">{facts(state).map(([name, value]) => <div key={name} className="flex flex-wrap justify-between gap-x-6 gap-y-0.5 border-b border-border py-3"><dt>{name}</dt><dd className="m-0 text-right phone:text-left">{value}</dd></div>)}</dl>
      <Button id="workspace-reset" variant="destructive" className="mt-6" disabled={busy} onClick={open}>Reset the workspace</Button>
    </>}
    {asking && <ConfirmDialog title="Reset the workspace?" description="It starts after five minutes, and you can cancel it until then. Closed accounts lose their password and Google link, and cannot come back." confirm="Start the five minutes" keep="Keep everything" variant="destructive" busy={busy} error={error} returnTo="workspace-reset" blocked={!asking.designer || asking.typed !== PHRASE} onConfirm={start} onClose={() => { setAsking(null); setError('') }}>
      <dl className="m-0 mb-4.5">{[['Leaves the lists', count(state.counts.projects, 'project', 'projects')], ['Admin who stays', admin ? `${admin.label}${admin.email ? `, ${admin.email}` : ''}` : 'You']].map(([name, value]) => <div key={name} className="flex justify-between gap-4 border-b border-border py-2"><dt>{name}</dt><dd className="m-0 text-right font-semibold wrap-anywhere">{value}</dd></div>)}</dl>
      <div className="flex flex-col gap-4">
        <FormField label="Designer who stays" error={state.designers.length ? '' : 'There is no designer to keep. Create an account first.'}>{props => <NativeSelect value={asking.designer} disabled={busy} onChange={event => setAsking({ ...asking, designer: event.target.value })} {...props}><option value="" disabled>Choose a designer</option>{state.designers.map(one => <option key={one.id} value={one.id}>{one.label}{one.email && `, ${one.email}`}</option>)}</NativeSelect>}</FormField>
        <FormField label={`Type ${PHRASE}`} hint="Capital letters count.">{props => <Input autoComplete="off" spellCheck={false} disabled={busy} value={asking.typed} onChange={event => setAsking({ ...asking, typed: event.target.value })} {...props}/>}</FormField>
      </div>
    </ConfirmDialog>}
  </section>
}
