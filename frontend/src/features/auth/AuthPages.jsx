import { useEffect, useState } from 'react'

import { AuthLayout } from './AuthLayout.jsx'
import { ForgotPasswordPage } from './ForgotPasswordPage.jsx'
import { RegisterPage } from './RegisterPage.jsx'
import { SignInPage } from './SignInPage.jsx'

const PAGES = { '/signin': SignInPage, '/forgot': ForgotPasswordPage, '/register': RegisterPage }

/** The pages for someone who is not signed in. A typed email or username follows them from page to page. */
export function AuthPages({ route, session }) {
  const [who, setWho] = useState('')
  const signedIn = session.status === 'authenticated'
  useEffect(() => { if (signedIn) window.location.replace('#/app') }, [signedIn])
  const Page = PAGES[route]
  return <AuthLayout>
    {signedIn || session.status === 'loading'
      ? <p role="status" className="m-0 text-muted-foreground">{signedIn ? 'Opening VED…' : 'Checking if you are signed in…'}</p>
      : <Page key={route} session={session} who={who} onWho={setWho}/>}
  </AuthLayout>
}
