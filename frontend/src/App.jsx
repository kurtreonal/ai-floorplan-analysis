import { AUTH_ENABLED } from './api/auth.js'
import { ProtectedAppPage } from './features/auth/ProtectedAppPage.jsx'
import { AuthPages } from './features/auth/AuthPages.jsx'
import { useAuthSession } from './features/auth/useAuthSession.js'
import { LandingPage } from './features/landing/LandingPage.jsx'
import { isAuthRoute } from './routes/authRoutes.js'
import { useHashRoute } from './routes/useHashRoute.js'

function App() {
  const route = useHashRoute()
  const appPath = route.split('?')[0]
  const session = useAuthSession({ enabled: AUTH_ENABLED })

  if (AUTH_ENABLED && isAuthRoute(route)) {
    return <AuthPages route={route} session={session} />
  }

  if (
    AUTH_ENABLED
    && (appPath === '/app' || appPath === '/app/settings' || appPath === '/app/clients' || appPath.startsWith('/app/clients/') || appPath === '/app/projects' || appPath.startsWith('/app/projects/') || appPath === '/app/admin' || appPath.startsWith('/app/admin/'))
  ) {
    return <ProtectedAppPage route={route} session={session} />
  }

  return <LandingPage authEnabled={AUTH_ENABLED} session={session} />
}

export default App
