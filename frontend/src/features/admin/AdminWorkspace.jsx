import { useState } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { TabsNav } from '../../components/ui/tabs.jsx'
import { getAdminHref } from '../../routes/projectRoutes.js'
import { AdminAssemblies } from './AdminAssemblies.jsx'
import { AdminDraftReviews } from './AdminDraftReviews.jsx'
import { AdminLegendPanel } from './AdminLegendPanel.jsx'
import { AdminMaterialCatalog } from './AdminMaterialCatalog.jsx'
import { AdminMaterialImport } from './AdminMaterialImport.jsx'
import { AdminUsers } from './AdminUsers.jsx'
import { AdminWiringPairs } from './AdminWiringPairs.jsx'
import './adminCatalog.css'

const CATALOG = [
  { id: 'prices', label: 'Prices' }, { id: 'assemblies', label: 'Assemblies' },
  { id: 'pairs', label: 'Wire and conduit' }, { id: 'legends', label: 'Symbol legends' },
].map(tab => ({ ...tab, href: getAdminHref(tab.id) }))

function Prices() {
  const [showImport, setShowImport] = useState(false)
  return <>
    <AdminMaterialCatalog onImport={() => setShowImport(current => !current)} onOpenAssemblies={() => window.location.assign(getAdminHref('assemblies'))}/>
    {showImport && <section className="admin-import-panel"><header><h2>Import price workbook</h2><Button variant="ghost" onClick={() => setShowImport(false)}>Close import</Button></header><AdminMaterialImport/></section>}
  </>
}

/** The Admin's People, Reviews, and Prices and materials pages. */
export function AdminWorkspace({ view = 'users' }) {
  if (view === 'reviews') return <section aria-label="Reviews" className="admin-section-content"><PageHeading title="Reviews" intro="Plans that designers sent for approval."/><AdminDraftReviews/></section>
  if (view === 'users') return <section aria-label="People" className="admin-section-content"><PageHeading title="People" intro="Everyone who can sign in, and who is waiting for an account."/><AdminUsers/></section>
  return <section aria-label="Prices and materials">
    <PageHeading title="Prices and materials"/>
    <TabsNav label="Prices and materials" items={CATALOG} current={view} className="mb-6"/>
    {view === 'pairs' ? <AdminWiringPairs/> : <div className="admin-section-content">{view === 'assemblies' ? <AdminAssemblies/> : view === 'legends' ? <AdminLegendPanel/> : <Prices/>}</div>}
  </section>
}
