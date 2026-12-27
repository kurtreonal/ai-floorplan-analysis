import { AUTH_ENABLED } from './api/auth.js'
import { PagePart } from './components/PagePart.jsx'
import { useAuthSession } from './features/auth/useAuthSession.js'
import { lazyPart } from './lib/lazyPart.js'
import { isAuthRoute } from './routes/authRoutes.js'
import { useHashRoute } from './routes/useHashRoute.js'

// A visitor does not download the app, and someone who is signed in does not download the public page.
const ProtectedAppPage = lazyPart(() => import('./features/auth/ProtectedAppPage.jsx'), 'ProtectedAppPage')
const AuthPages = lazyPart(() => import('./features/auth/AuthPages.jsx'), 'AuthPages')
const LandingPage = lazyPart(() => import('./features/landing/LandingPage.jsx'), 'LandingPage')

const page = (place, children) => <PagePart place={place} label="Opening VED…" className="min-h-svh">{children}</PagePart>

function App() {
  const route = useHashRoute()
  const appPath = route.split('?')[0]
  const session = useAuthSession({ enabled: AUTH_ENABLED })

  if (AUTH_ENABLED && isAuthRoute(route)) {
    return page('auth', <AuthPages route={route} session={session} />)
  }

  if (
    AUTH_ENABLED
    && /^\/app(\/(settings|account|messages)|\/(clients|projects|admin)(\/.*)?)?$/.test(appPath)
  ) {
    return page('app', <ProtectedAppPage route={route} session={session} />)
  }

  return page('landing', <LandingPage authEnabled={AUTH_ENABLED} session={session} />)
}

export default App
