import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'

const when = value => value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''

// T2.2 (owner answer Q10): the Admin writes the process and terms text. Each save is a new
// version; earlier ones stay readable as proof of what Clients agreed to.
export function AdminProcessTerms() {
  const [record, setRecord] = useState(null), [body, setBody] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('')
  useEffect(() => {
    const c = new AbortController()
    workflowRequest('/admin/process-terms', { signal: c.signal })
      .then(data => { setRecord(data); setBody(data.versions[0]?.body ?? data.draft) })
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [])
  const [latest, ...earlier] = record?.versions ?? []
  async function save(event) {
    event.preventDefault(); if (busy) return
    setBusy(true); setError(''); setMessage('')
    try {
      const saved = await workflowRequest('/admin/process-terms', { method: 'POST', body: { body, expected_version: latest?.version ?? 0 } })
      setRecord(saved); setBody(saved.versions[0].body)
      setMessage(`Version ${saved.versions[0].version} saved. New project requests must agree to it.`)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <section aria-labelledby="process-terms-title"><h2 id="process-terms-title">Process and terms</h2>
    <p>Clients read this and tick a checkbox before they send a project request. VED keeps the version and the date with each request.</p>
    {!record && !error && <Loading label="Loading the process and terms…"/>}
    {record && <form className="admin-config-form process-terms-form" onSubmit={save}>
      {latest ? <p>Current: version {latest.version}, saved {when(latest.created_at)}{latest.created_by_name ? ` by ${latest.created_by_name}` : ''}.</p>
        : <p role="note" className="process-terms-warning"><strong>No text is saved yet, so Clients agree to nothing.</strong> The text below is a draft of how the app works, for VED to review. It has no legal terms. Clients see it only after you save it.</p>}
      <label>Text for Clients<textarea required rows={16} maxLength={10000} value={body} disabled={busy || !record.writable} onChange={event => setBody(event.target.value)}/>
        <small>Don't enter prices or percentages here. The extra charge is shown beside this text and comes from Shared defaults.</small></label>
      <footer className="admin-config-footer"><Button type="submit" disabled={busy || !record.writable || !body.trim() || body.trim() === latest?.body}>{busy ? 'Saving…' : `Save as version ${(latest?.version ?? 0) + 1}`}</Button>{message && <p role="status">{message}</p>}</footer>
    </form>}
    {record && !record.writable && <p role="note">The process and terms storage needs Admin setup before the text can be saved.</p>}
    {error && <p role="alert">{error}</p>}
    {earlier.length > 0 && <details className="process-terms-history"><summary>Earlier versions ({earlier.length})</summary>
      {earlier.map(item => <article key={item.version}><h3>Version {item.version} · {when(item.created_at)}{item.created_by_name ? ` · ${item.created_by_name}` : ''}</h3><p className="process-terms-body">{item.body}</p></article>)}</details>}
  </section>
}
