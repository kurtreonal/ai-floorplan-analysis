// The API session cookie and the Google OAuth callback are bound to the host
// named in VITE_API_BASE_URL (http://localhost:8000 by default). Browsers treat
// localhost, 127.0.0.1 and [::1] as different sites, so a page opened on
// http://127.0.0.1:5173 is refused by CORS and never receives the session
// cookie. When both the page and the API are on loopback but use different
// names, return the same page URL on the API's host name so the app can
// redirect there before it renders.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

export function canonicalLoopbackUrl(pageHref, apiBaseUrl) {
  if (!pageHref || !apiBaseUrl) return null
  let page, api
  try {
    page = new URL(pageHref)
    api = new URL(apiBaseUrl)
  } catch {
    return null
  }
  if (!LOOPBACK_HOSTS.has(page.hostname) || !LOOPBACK_HOSTS.has(api.hostname)) return null
  if (page.hostname === api.hostname) return null
  page.hostname = api.hostname
  return page.href
}
