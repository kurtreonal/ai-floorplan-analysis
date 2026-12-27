import { useEffect, useRef, useState } from 'react'

import { PagePart } from '../../components/PagePart.jsx'
import { WorkspaceSidebar } from '../../components/WorkspaceSidebar.jsx'
import { getProtectedRouteRedirect } from '../../routes/authRoutes.js'
import { parseProjectRoute } from '../../routes/projectRoutes.js'
import { AdminHome, DesignerHome } from '../projects/HomePage.jsx'
import { NewProjectPage } from '../projects/NewProjectPage.jsx'
import { ProjectsPage } from '../projects/ProjectsPage.jsx'
import { ProjectDetailPage } from '../projects/ProjectDetailPage.jsx'
import { Viewer3DErrorBoundary } from '../viewer-3d/Viewer3DErrorBoundary.jsx'
import '../../components/workspace.css'
import { UserPreferencesProvider } from '../settings/UserPreferences.jsx'
import { AccountPage } from '../settings/AccountPage.jsx'
import { AuthRecoveryScreen } from './AuthRecoveryScreen.jsx'
import { MutationNotifications } from '../../components/MutationNotifications.jsx'
import { ProjectMessagesProvider } from '../messages/ProjectMessagesProvider.jsx'
import { MessagesPage } from '../messages/MessagesPage.jsx'
import { Alert } from '../../components/ui/alert.jsx'
import { PageLoading } from '../../components/ui/loading.jsx'
import { lazyPart } from '../../lib/lazyPart.js'
import { cn } from '../../lib/utils.js'

// The everyday pages come with the app. A plan, a 3D view and the pages of one role are downloaded when opened.
const PlanEditorPage = lazyPart(() => import('../detection-review/PlanEditorPage.jsx'), 'PlanEditorPage')
const DetectionReviewPage = lazyPart(() => import('../detection-review/DetectionReviewPage.jsx'), 'DetectionReviewPage')
const LayoutEditorPage = lazyPart(() => import('../editor-2d/LayoutEditorPage.jsx'), 'LayoutEditorPage')
const Viewer3DPage = lazyPart(() => import('../viewer-3d/Viewer3DPage.jsx'), 'default')
const EstimatePage = lazyPart(() => import('../estimation/EstimatePage.jsx'), 'EstimatePage')
const ClientPortal = lazyPart(() => import('../projects/ClientPortal.jsx'), 'ClientPortal')
const AdminSettings = lazyPart(() => import('../admin/AdminSettings.jsx'), 'AdminSettings')
const AdminWorkspace = lazyPart(() => import('../admin/AdminWorkspace.jsx'), 'AdminWorkspace')
const AdminSymbolLabelling = lazyPart(() => import('../admin/AdminSymbolLabelling.jsx'), 'AdminSymbolLabelling')

const OPENING = { 'plan-editor': 'Opening the plan…', 'detection-review': 'Opening the plan…', layout: 'Opening the layout…', 'viewer-3d': 'Loading the 3D viewer…' }

export function ProtectedAppPage({ route, session }) {
  const [navigationBlocked, setNavigationBlocked] = useState(false)
  const wasSignedIn = useRef(false), content = useRef(null)
  useEffect(() => {
    if (session.status === 'authenticated') wasSignedIn.current = true
    const redirect = getProtectedRouteRedirect(session.status, wasSignedIn.current)
    if (redirect) {
      window.location.replace(redirect)
    }
  }, [session.status])

  if (session.status === 'loading' || session.status === 'unauthenticated') {
    return (
      <main className="grid min-h-svh place-items-center bg-background text-muted-foreground">
        <PageLoading label="Opening VED…"/>
      </main>
    )
  }

  if (session.status === 'error') {
    return <AuthRecoveryScreen onRetry={session.retry}/>
  }

  const projectRoute = parseProjectRoute(route)
  const { user } = session, { view } = projectRoute
  const admin = user.role === 'ADMIN'
  // The settings hold what is shared by everyone, so only an Admin has them.
  const settings = admin && (view === 'settings' ? projectRoute.settingsSection : view === 'administration' && ['labelling', 'activity'].includes(projectRoute.adminSection) && projectRoute.adminSection)
  const editor = view === 'plan-editor'
  const shared = view === 'account' || (view === 'settings' && !admin) ? <AccountPage user={user}/>
    : view === 'messages' ? <MessagesPage user={user} conversation={projectRoute.conversation} compose={projectRoute.compose}/>
      : settings ? <AdminSettings section={settings} userId={user.id}/>
        : user.role === 'CLIENT' ? <ClientPortal user={user} route={projectRoute}/> : null

  return (
    <UserPreferencesProvider key={user.id ?? user.email ?? 'session'} userId={user.id ?? user.email ?? 'session'} loadSharedDefaults={user.role !== 'CLIENT'}>
    <MutationNotifications/>
    <ProjectMessagesProvider>
    {/* The menu and the page side by side. The plan editor has the whole window and stays light. */}
    <div data-theme={editor ? 'light' : undefined} className={cn('grid min-h-screen bg-background text-foreground phone:block', editor ? 'grid-cols-[minmax(0,1fr)]' : 'grid-cols-[248px_minmax(0,1fr)]')}>
      {/* A plain link would change the address, which is where the open page is kept. */}
      <a href="#content" className="fixed top-3 left-3 z-70 -translate-y-20 rounded-md bg-secondary px-4 py-3 font-semibold text-secondary-foreground focus:translate-y-0" onClick={event => { event.preventDefault(); content.current?.focus() }}>Skip to content</a>
      <WorkspaceSidebar projectRoute={projectRoute} session={session} navigationBlocked={navigationBlocked} />
      <main ref={content} id="content" tabIndex={-1} className={cn('min-w-0 outline-none', !editor && 'mx-auto w-full max-w-[1900px] px-11 pt-8.5 pb-14 max-[1350px]:px-7 max-[1350px]:pt-7 max-[1350px]:pb-12.5 phone:px-5 phone:pt-5 phone:pb-10')}>
        {session.error && <Alert variant="destructive" className="mb-5">{session.error}</Alert>}
        <PagePart place={view} label={OPENING[view] || 'Opening the page…'}>
        {shared || <>
        {view === 'dashboard' && (projectRoute.section ? <ProjectsPage key={projectRoute.clientFilter || ''} role={user.role} clientFilter={projectRoute.clientFilter}/> : admin ? <AdminHome/> : <DesignerHome/>)}
        {view === 'new-project' && (admin ? <NewProjectPage/> : <p role="alert">Only an admin can open this page.</p>)}
        {view === 'administration' && (admin ? <AdminWorkspace key={projectRoute.adminSection} view={projectRoute.adminSection} people={projectRoute.people} reviews={projectRoute.reviews} review={projectRoute.review}/>
          : projectRoute.adminSection === 'labelling' ? <AdminSymbolLabelling page userId={user.id}/>
            : <p role="alert">Only an admin can open this page.</p>)}
        {view === 'project' && (
          <ProjectDetailPage key={projectRoute.projectId} projectId={projectRoute.projectId} tab={projectRoute.tab} session={session} />
        )}
        {view === 'estimates' && <EstimatePage key={projectRoute.projectId} projectId={projectRoute.projectId} session={session} />}
        {view === 'detection-review' && (
          <DetectionReviewPage
            key={`${projectRoute.projectId}-${projectRoute.floorPlanId}-${projectRoute.processingJobId}`}
            projectId={projectRoute.projectId}
            floorPlanId={projectRoute.floorPlanId}
            processingJobId={projectRoute.processingJobId}
          />
        )}
        {view === 'plan-editor' && (
          <PlanEditorPage
            key={`${projectRoute.projectId}-${projectRoute.projectFloorId}-${projectRoute.floorPlanId}-${projectRoute.processingJobId}`}
            projectId={projectRoute.projectId}
            projectFloorId={projectRoute.projectFloorId}
            floorPlanId={projectRoute.floorPlanId}
            processingJobId={projectRoute.processingJobId}
            measurementAction={projectRoute.measurementAction}
            measurementTarget={projectRoute.measurementTarget}
            measurementTargets={projectRoute.measurementTargets}
            session={session}
          />
        )}
        {view === 'layout' && (
          <LayoutEditorPage
            key={`${projectRoute.projectId}-${projectRoute.projectFloorId}`}
            projectId={projectRoute.projectId}
            projectFloorId={projectRoute.projectFloorId}
            session={session}
            onDirtyChange={setNavigationBlocked}
          />
        )}
        {view === 'viewer-3d' && (
          <Viewer3DErrorBoundary
            key={`${projectRoute.projectId}-${projectRoute.projectFloorId}`}
            projectId={projectRoute.projectId}
            title="3D viewer unavailable"
          >
            <Viewer3DPage
              projectId={projectRoute.projectId}
              projectFloorId={projectRoute.projectFloorId}
            />
          </Viewer3DErrorBoundary>
        )}
        {view === 'invalid' && (
          <ProjectDetailPage projectId={null} session={session} />
        )}
        </>}
        </PagePart>
      </main>
    </div>
    </ProjectMessagesProvider>
    </UserPreferencesProvider>
  )
}
