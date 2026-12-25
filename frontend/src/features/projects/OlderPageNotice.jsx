import { Button } from '../../components/ui/button.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { getProjectHref } from '../../routes/projectRoutes.js'

/** An old address that has nothing to show: says why, and opens the place that has it now. */
export function OlderPageNotice({ projectId, title, children }) {
  return <article className="max-w-[680px]">
    <a className="font-medium text-foreground underline underline-offset-3" href={getProjectHref(projectId)}>Back to the project</a>
    <PageHeading className="mt-3 mb-0" title={title}/>
    <p role="status" className="mt-3 mb-5 leading-normal">{children}</p>
    <Button asChild><a href={getProjectHref(projectId, 'plans')}>Open the plans</a></Button>
  </article>
}
