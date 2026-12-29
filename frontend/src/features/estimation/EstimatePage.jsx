import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { ApprovedClientBOM } from '../projects/ApprovedClientBOM.jsx'
import { BOMPanel } from './BOMPanel.jsx'

// The Client's cost is the BOM an Admin captures when approving a Designer
// proposal (panel audit D1). Staff see the same captured copy here.
function ApprovedBOMSection({ projectId, approved }) {
  if (approved.state === 'loading') return <Loading label="Loading what the Client sees…" rows={2}/>
  if (approved.state === 'unavailable') return null  // project missing or not accessible; the page already says so
  if (approved.state === 'error') return <p role="alert">{approved.error}</p>
  if (!approved.value?.estimate) return <section className="rounded-lg bg-muted px-5 py-4" aria-labelledby="approved-bom-title">
    <h2 id="approved-bom-title" className="m-0 text-lg font-semibold">What the Client sees</h2>
    <p className="mt-1 mb-0">Nothing yet. After an Admin approves a plan, the Client gets its material list. Until then, the list below is the working total.</p>
  </section>
  return <ApprovedClientBOM estimate={approved.value.estimate} projectId={projectId} publishedAt={approved.value.published_at} decision={approved.value.decision} bidUrl={`/projects/${projectId}/bid-summary`}/>
}

function Page({ projectId, session }) {
  const [attempt, setAttempt] = useState(0), reload = () => setAttempt(value => value + 1)
  const [approved, setApproved] = useState({ state: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    workflowRequest(`/projects/${projectId}/approved-bom`, { signal: controller.signal }).then((value) => {
      if (!controller.signal.aborted) setApproved({ state: 'ready', value })
    }).catch((error) => {
      if (controller.signal.aborted) return
      if (error.status === 401) { window.location.replace('#/signin?reason=session-expired'); return }
      if (error.status === 404) { setApproved({ state: 'unavailable' }); return }
      setApproved({ state: 'error', error: 'What the Client sees could not be loaded. The material list below is not affected.' })
    })
    return () => controller.abort()
  }, [projectId, attempt])

  return <article className="grid gap-5.5" aria-labelledby="estimate-title">
    <header><a className="font-medium text-foreground underline underline-offset-3" href={getProjectHref(projectId)}>Back to the project</a>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div><h1 id="estimate-title" className="m-0 text-[32px] leading-tight font-semibold tracking-[-.02em]">Materials and cost</h1><p className="mt-1.5 mb-0 text-muted-foreground">All floors and plans together. The Client sees only the list that an Admin approves.</p></div><Button variant="outline" onClick={reload}>Reload</Button></div></header>
    <ApprovedBOMSection projectId={projectId} approved={approved} />
    <BOMPanel projectId={projectId} refreshKey={attempt} designer={session?.user?.role === 'DESIGNER'} onPricesApplied={reload}/>
  </article>
}

export function EstimatePage(props) {
  return <Page key={props.projectId} {...props} />
}
