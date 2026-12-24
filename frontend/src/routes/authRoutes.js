const AUTH_ROUTES = ['/signin', '/forgot', '/register']
export const isAuthRoute = (route) => AUTH_ROUTES.includes(route)

/** Where a page inside the app sends someone without a session. Signing out needs no reason. */
export function getProtectedRouteRedirect(status, wasSignedIn = false) {
  if (status !== 'unauthenticated') return null
  return wasSignedIn ? '#/signin' : '#/signin?reason=authentication-required'
}
