import { useCallback, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { useLoaded } from '../../lib/useLoaded.js'
import { useSend } from '../../lib/useSend.js'
import { TermsText } from '../projects/ProcessTerms.jsx'
import { onDay } from '../projects/projectSteps.js'
import { SettingsHeading } from './SettingsHeading.jsx'

const Version = ({ item }) => <><strong className="font-semibold">Version {item.version}</strong>, saved {onDay(item.created_at)}{item.created_by_name && ` by ${item.created_by_name}`}</>
const Paper = ({ children }) => <div className="rounded-xl border border-border px-6 py-5 phone:px-4.5">{children}</div>

// Each save is a new version. The earlier ones stay readable, as proof of what clients agreed to (T2.2).
function Terms({ data, reload }) {
  const [typed, setTyped] = useState(null), [saved, setSaved] = useState(null), [reading, setReading] = useState(null) // typed: the text while it is changed
  const { busy, error, setError, run } = useSend()
  const [latest] = data.versions, older = typed === null ? data.versions.slice(1) : data.versions, now = latest?.body ?? data.draft, next = (latest?.version ?? 0) + 1
  const focus = useCallback(element => element?.focus({ preventScroll: true }), [])
  const save = event => {
    event.preventDefault()
    if (!busy) run(async () => {
      let record
      try { record = await workflowRequest('/admin/process-terms', { method: 'POST', body: { body: typed, expected_version: latest?.version ?? 0 } }) } catch (failure) {
        if (failure.status !== 409) throw failure
        await reload()
        throw new Error('Someone else saved a newer version. Your text is still here. Read theirs below, then save again.', { cause: failure })
      }
      await reload(); setTyped(null); setSaved(record.versions[0].version)
    })
  }
  return <>
    <div className="flex flex-col gap-3 not-empty:mb-5">
      {!data.writable && <Alert variant="warning">The text can’t be saved now, because the database is not set up for it.</Alert>}
      {!latest && <Alert variant="warning"><strong className="block font-semibold">No text is saved yet, so clients agree to nothing.</strong>This is a draft of how the app works, for VED to check. It has no legal terms. Clients see it only after you save it.</Alert>}
      {saved && typed === null && <Alert variant="success">Version {saved} is saved. New project requests must agree to it.</Alert>}
    </div>
    {typed === null ? <div className="animate-in duration-200 fade-in-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2"><p className="m-0">{latest ? <Version item={latest}/> : 'Draft, not saved'}</p><Button variant={latest ? 'outline' : 'default'} disabled={!data.writable} onClick={() => { setSaved(null); setError(''); setTyped(now) }}><Icon name="edit"/>{latest ? 'Change the text' : 'Check and save the text'}</Button></div>
      <Paper><TermsText body={now}/></Paper>
    </div> : <form className="flex animate-in flex-col gap-4 duration-200 fade-in-0" onSubmit={save}>
      <FormField label="Text for clients" hint="Start a line with a number to make a list. Leave out prices and percentages: clients see the extra charge beside this text, and it comes from Bid rates.">{props => <Textarea ref={focus} rows={18} maxLength={10000} readOnly={busy} value={typed} onChange={event => setTyped(event.target.value)} {...props}/>}</FormField>
      <FieldError>{error}</FieldError>
      <div className="flex flex-wrap gap-2.5"><Button type="submit" disabled={busy || !typed.trim() || typed.trim() === latest?.body}>{busy ? 'Saving…' : `Save as version ${next}`}</Button><Button variant="outline" disabled={busy} onClick={() => setTyped(null)}>Cancel</Button></div>
    </form>}
    {older.length > 0 && <section className="mt-9"><h3 className="m-0 mb-1 text-[21px] leading-tight font-semibold">{typed === null ? 'Earlier versions' : 'Saved versions'}</h3>
      <ul className="m-0 list-none p-0">{older.map(item => { const open = reading === item.version; return <li key={item.version} className="border-b border-border py-2">
        <div className="flex items-center justify-between gap-4"><p className="m-0"><Version item={item}/></p><Button variant="ghost" className="px-2 underline underline-offset-3" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Read'} version ${item.version}`} onClick={() => setReading(open ? null : item.version)}>{open ? 'Hide' : 'Read'}</Button></div>
        {open && <div className="my-3 animate-in duration-200 fade-in-0"><Paper><TermsText body={item.body}/></Paper></div>}
      </li> })}</ul></section>}
  </>
}

const load = signal => workflowRequest('/admin/process-terms', { signal })

/** The text a client agrees to before a project request. */
export function AdminProcessTerms() {
  const { data, state, retry, reload } = useLoaded(load)
  return <section aria-labelledby="settings-title">
    <SettingsHeading title="Process and terms" intro="Clients agree to this text before they send a project request."/>
    {state === 'loading' ? <Loading label="Loading the process and terms…" plain rows={8}/> : state === 'error' ? <Empty role="alert"><EmptyTitle>The text did not load</EmptyTitle><EmptyDescription>VED could not get the process and terms.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty> : <Terms data={data} reload={reload}/>}
  </section>
}
