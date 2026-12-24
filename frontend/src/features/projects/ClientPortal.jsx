import { ClientHome } from './ClientHome.jsx'
import { ClientProjectPage } from './ClientProjectPage.jsx'
import { ClientRequestPage } from './ClientRequestPage.jsx'

/** The pages of a Client. The address says which one; every other address leads to their projects. */
export function ClientPortal({ user, route }) {
  if (route.view === 'project') return <ClientProjectPage projectId={route.projectId} tab={route.tab}/>
  if (route.view === 'new-project') return <ClientRequestPage/>
  return <ClientHome user={user}/>
}
