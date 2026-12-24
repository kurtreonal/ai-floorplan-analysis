import { PageHeading } from '../../components/ui/page-heading.jsx'
import { getAdminHref } from '../../routes/projectRoutes.js'
import { AdminActivity } from './AdminActivity.jsx'
import { AdminDefaults } from './AdminDefaults.jsx'
import { AdminProcessTerms } from './AdminProcessTerms.jsx'
import { AdminSymbolLabelling } from './AdminSymbolLabelling.jsx'
import { AdminWorkspaceReset } from './AdminWorkspaceReset.jsx'
import './adminCatalog.css'

const SECTIONS = [
  ['defaults', 'Shared defaults', '#/app/settings?section=defaults', AdminDefaults],
  ['process-terms', 'Process and terms', '#/app/settings?section=process-terms', AdminProcessTerms],
  ['labelling', 'Symbol labelling', getAdminHref('labelling'), AdminSymbolLabelling],
  ['activity', 'Activity log', getAdminHref('activity'), AdminActivity],
  ['workspace-data', 'Workspace data', '#/app/settings?section=workspace-data', AdminWorkspaceReset],
]

/** What applies to the whole workspace. Prices, people and reviews have their own places in the menu. */
export function AdminSettings({ section }) {
  const [, , , Section] = SECTIONS.find(([id]) => id === section) || SECTIONS[0]
  return <section aria-label="Settings">
    <PageHeading title="Settings"/>
    <div className="grid grid-cols-[210px_minmax(0,1fr)] items-start gap-x-12 gap-y-7 max-[1100px]:grid-cols-1">
      <nav aria-label="Settings sections"><ul className="m-0 flex list-none flex-col gap-0.75 p-0 max-[1100px]:flex-row max-[1100px]:overflow-x-auto max-[1100px]:p-1">{SECTIONS.map(([id, label, href]) => <li key={id} className="shrink-0">
        <a data-slot="menu-item" href={href} aria-current={section === id ? 'page' : undefined} className="flex min-h-11 items-center rounded-md px-3 font-medium whitespace-nowrap text-foreground no-underline transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring aria-[current=page]:bg-accent aria-[current=page]:font-semibold">{label}</a>
      </li>)}</ul></nav>
      <div className="admin-section-content studio-settings"><Section/></div>
    </div>
  </section>
}
