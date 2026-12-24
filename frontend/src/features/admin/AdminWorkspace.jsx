import { useState } from 'react'
import { HeadingPlace, PageHeading } from '../../components/ui/page-heading.jsx'
import { TabsNav } from '../../components/ui/tabs.jsx'
import { getAdminHref } from '../../routes/projectRoutes.js'
import { AdminAssemblies } from './AdminAssemblies.jsx'
import { AdminDraftReviews } from './AdminDraftReviews.jsx'
import { AdminLegendPanel } from './AdminLegendPanel.jsx'
import { AdminMaterialCatalog } from './AdminMaterialCatalog.jsx'
import { AdminWiringPairs } from './AdminWiringPairs.jsx'
import { PeoplePage } from './PeoplePage.jsx'

const CATALOG = [['prices', 'Prices', AdminMaterialCatalog], ['assemblies', 'Assemblies', AdminAssemblies], ['pairs', 'Wire and conduit', AdminWiringPairs], ['legends', 'Symbol legends', AdminLegendPanel]]
const TABS = CATALOG.map(([id, label]) => ({ id, label, href: getAdminHref(id) }))

/** One heading for the four tabs. Each tab puts its own buttons in it. */
function Catalog({ view }) {
  const [place, setPlace] = useState(null)
  const [, , Tab] = CATALOG.find(([id]) => id === view)
  return <section aria-label="Prices and materials">
    <PageHeading title="Prices and materials"><div ref={setPlace} className="contents"/></PageHeading>
    <TabsNav label="Prices and materials" items={TABS} current={view} className="mb-6"/>
    <HeadingPlace value={place}><Tab/></HeadingPlace>
  </section>
}

/** The Admin's People, Reviews, and Prices and materials pages. */
export function AdminWorkspace({ view = 'users', people }) {
  if (view === 'users') return <PeoplePage tab={people}/>
  if (view === 'reviews') return <section aria-label="Reviews" className="admin-section-content"><PageHeading title="Reviews" intro="Plans that designers sent for approval."/><AdminDraftReviews/></section>
  return <Catalog view={view}/>
}
