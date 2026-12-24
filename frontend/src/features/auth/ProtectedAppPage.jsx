import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { WorkspaceSidebar } from '../../components/WorkspaceSidebar.jsx'
import { getProtectedRouteRedirect } from '../../routes/authRoutes.js'
import { parseProjectRoute } from '../../routes/projectRoutes.js'
import { ProjectDashboardPage } from '../projects/ProjectDashboardPage.jsx'
import { ProjectDetailPage } from '../projects/ProjectDetailPage.jsx'
import { DetectionReviewPage } from '../detection-review/DetectionReviewPage.jsx'
import { DemoInterpretationPage } from '../detection-review/DemoInterpretationPage.jsx'
import { LayoutEditorPage } from '../editor-2d/LayoutEditorPage.jsx'
import { EstimatePage } from '../estimation/EstimatePage.jsx'
import { Viewer3DErrorBoundary } from '../viewer-3d/Viewer3DErrorBoundary.jsx'
import '../projects/projects.css'
import '../../components/workspace.css'
import { UserPreferencesProvider } from '../settings/UserPreferences.jsx'
import { UserSettingsPage } from '../settings/UserSettingsPage.jsx'
import { AdminSymbolLabelling } from '../admin/AdminSymbolLabelling.jsx'
import { AuthRecoveryScreen } from './AuthRecoveryScreen.jsx'
import { ClientPortal } from '../projects/ClientPortal.jsx'
import '../projects/clientWorkflow.css'
import { MutationNotifications } from '../../components/MutationNotifications.jsx'
import { NotificationCenter } from '../../components/NotificationCenter.jsx'
import { ProjectMessagesProvider } from '../messages/ProjectMessagesProvider.jsx'
import { ContactCenter } from '../contact/ContactCenter.jsx'
import { AdminWorkspace } from '../admin/AdminWorkspace.jsx'

const Viewer3DPage = lazy(() => import('../viewer-3d/Viewer3DPage.jsx'))

export function ProtectedAppPage({ route, session }) {
  const [navigationBlocked, setNavigationBlocked] = useState(false)
  const wasSignedIn = useRef(false)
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
        <p className="m-0" role="status">Opening VED…</p>
      </main>
    )
  }

  if (session.status === 'error') {
    return <AuthRecoveryScreen onRetry={session.retry}/>
  }

  const projectRoute = parseProjectRoute(route)

  return (
    <UserPreferencesProvider key={session.user.id ?? session.user.email ?? 'session'} userId={session.user.id ?? session.user.email ?? 'session'} loadSharedDefaults={session.user.role !== 'CLIENT'}>
    <MutationNotifications/>
    <ProjectMessagesProvider>
    <div className={`project-app studio-shell${projectRoute.view === 'demo-interpretation' ? ' studio-canvas-first' : ''}`}>
      <WorkspaceSidebar projectRoute={projectRoute} session={session} navigationBlocked={navigationBlocked} />
      <div className="studio-content">
      <header className="studio-topbar"><div className="studio-topbar-start">{projectRoute.view!=='demo-interpretation' && <NotificationCenter role={session.user.role}/>}<span className="mono">VED / {projectRoute.projectId ? `PROJECT ${projectRoute.projectId}` : projectRoute.view === 'administration' ? 'ADMINISTRATION' : !projectRoute.section && projectRoute.view === 'dashboard' ? 'DASHBOARD' : 'WORKSPACE'}</span></div><ContactCenter isAdmin={session.user.role==='ADMIN'}/></header>

      {session.error && (
        <div className="auth-message auth-message-error project-shell-error" role="alert">
          {session.error}
        </div>
      )}

      <main className="project-app-main">
        {projectRoute.view === 'settings' && <UserSettingsPage key={projectRoute.settingsSection} initialSection={projectRoute.settingsSection} isAdmin={session.user.role==='ADMIN'}/>}
        {session.user.role === 'CLIENT' && projectRoute.view !== 'settings' ? <ClientPortal/> : <>
        {projectRoute.view === 'dashboard' && <ProjectDashboardPage key={`${projectRoute.section || 'dashboard'}:${projectRoute.clientFilter || ''}`} session={session} initialSection={projectRoute.section} clientFilter={projectRoute.clientFilter} />}
        {projectRoute.view === 'administration' && (session.user.role === 'ADMIN' ? <AdminWorkspace key={projectRoute.adminSection} initialView={projectRoute.adminSection}/>
          : session.user.role === 'DESIGNER' && projectRoute.adminSection === 'labelling' ? <AdminSymbolLabelling/>
            : <p role="alert">Only Admin can open administration.</p>)}
        {projectRoute.view === 'project' && (
          <ProjectDetailPage projectId={projectRoute.projectId} session={session} />
        )}
        {projectRoute.view === 'estimates' && <EstimatePage key={projectRoute.projectId} projectId={projectRoute.projectId} session={session} />}
        {projectRoute.view === 'detection-review' && (
          <DetectionReviewPage
            key={`${projectRoute.projectId}-${projectRoute.floorPlanId}-${projectRoute.processingJobId}`}
            projectId={projectRoute.projectId}
            floorPlanId={projectRoute.floorPlanId}
            processingJobId={projectRoute.processingJobId}
          />
        )}
        {projectRoute.view === 'demo-interpretation' && (
          <DemoInterpretationPage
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
        {projectRoute.view === 'layout' && (
          <LayoutEditorPage
            key={`${projectRoute.projectId}-${projectRoute.projectFloorId}`}
            projectId={projectRoute.projectId}
            projectFloorId={projectRoute.projectFloorId}
            session={session}
            onDirtyChange={setNavigationBlocked}
          />
        )}
        {projectRoute.view === 'viewer-3d' && (
          <Viewer3DErrorBoundary
            key={`${projectRoute.projectId}-${projectRoute.projectFloorId}`}
            projectId={projectRoute.projectId}
            title="3D viewer unavailable"
          >
            <Suspense fallback={<div className="viewer-3d-route-state" role="status">Loading the 3D viewer…</div>}>
              <Viewer3DPage
                projectId={projectRoute.projectId}
                projectFloorId={projectRoute.projectFloorId}
              />
            </Suspense>
          </Viewer3DErrorBoundary>
        )}
        {projectRoute.view === 'invalid' && (
          <ProjectDetailPage projectId={null} session={session} />
        )}
        </>}
      </main>
      </div>
    </div>
    </ProjectMessagesProvider>
    </UserPreferencesProvider>
  )
}
