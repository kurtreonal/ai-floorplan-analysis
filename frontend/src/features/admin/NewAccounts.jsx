import { useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { useSend } from '../../lib/useSend.js'
import { DetailsList } from '../projects/DetailsList.jsx'
import { onDay } from '../projects/projectSteps.js'

const nameOf = request => request.name || request.email || 'Someone without a name'

/** People who registered, or tried to sign in with Google, and have no account yet. Only an Admin opens one,
 *  always as a Client; rejecting keeps that Google account or email address out. */
export function NewAccounts({ requests, note, onReviewed }) {
  const [sent, setSent] = useState(null), [rejecting, setRejecting] = useState(null) // sent: the id that is being saved
  const result = useRef(null)
  const { busy, error, setError, run } = useSend()
  const review = (request, action) => run(async () => {
    setSent(request.id)
    const saved = await workflowRequest(`/admin/signup-requests/${request.id}/${action}`, { method: 'POST' })
    setRejecting(null)
    await onReviewed(action === 'reject' ? `${nameOf(request)} was rejected and cannot sign in.`
      : saved.emailed ? `The account of ${nameOf(request)} is open. VED emailed ${request.email}.` : `The account of ${nameOf(request)} is open, but no email was sent. Tell them that they can sign in.`)
    setTimeout(() => result.current?.focus()) // The buttons of this person are gone.
  })
  return <>
    <div ref={result} tabIndex={-1} className="flex flex-col gap-3 outline-none not-empty:mb-6">{note && <Alert variant="success">{note}</Alert>}{error && !rejecting && <Alert variant="destructive">{error}</Alert>}</div>
    {!requests.length ? <Empty><EmptyTitle>No new accounts</EmptyTitle><EmptyDescription className="mb-0">People who register show up here first.</EmptyDescription></Empty>
      : <div className="@container"><ul className="m-0 grid list-none gap-x-14 gap-y-9 p-0 @min-[980px]:grid-cols-2">{requests.map((request, index) => <li key={request.id}>
        <h2 className="m-0 text-[22px] leading-tight font-semibold wrap-anywhere">{nameOf(request)}</h2>
        <p className="mt-1 mb-2 text-muted-foreground">{request.source === 'form' ? `Registered ${onDay(request.created_at)} with email` : `Tried to sign in with Google ${onDay(request.last_seen_at)}`}</p>
        <DetailsList items={[['Email', request.email ? <span className="flex flex-wrap items-center gap-x-3 gap-y-1">{request.email}{request.source === 'form' && <Badge variant="success">Confirmed</Badge>}</span> : 'Not shared'], ['Phone', request.phone_number], ['Location', request.location]]}/>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Button variant={index ? 'outline' : 'default'} disabled={busy} aria-label={`Activate ${nameOf(request)}`} onClick={() => review(request, 'activate')}>{busy && sent === request.id && !rejecting ? 'Activating…' : 'Activate'}</Button>
          <Button id={`reject-${request.id}`} variant="outline" disabled={busy} aria-label={`Reject ${nameOf(request)}`} onClick={() => { setError(''); setRejecting(request) }}>Reject</Button>
        </div>
        <p className="mt-3 mb-0 text-muted-foreground">Activate opens a client account. Until then, {request.name?.split(' ')[0] || 'this person'} cannot sign in.</p>
      </li>)}</ul></div>}
    {rejecting && <ConfirmDialog title={`Reject ${nameOf(rejecting)}?`} description={`${nameOf(rejecting)} cannot sign in to VED with this ${rejecting.source === 'form' ? 'email address' : 'Google account'}.`} confirm="Reject the account" keep="Keep it waiting" variant="destructive" busy={busy} error={error} returnTo={`reject-${rejecting.id}`} onConfirm={() => review(rejecting, 'reject')} onClose={() => setRejecting(null)}/>}
  </>
}
