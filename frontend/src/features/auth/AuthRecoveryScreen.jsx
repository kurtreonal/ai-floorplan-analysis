import { Button } from '../../components/ui/button.jsx'
import { AuthMessage } from './AuthFields.jsx'
import { AuthHeading, AuthLayout } from './AuthLayout.jsx'

/** Shown in place of the app when VED cannot be reached. */
export function AuthRecoveryScreen({ onRetry }) {
  return <AuthLayout>
    <AuthHeading focus>VED did not open</AuthHeading>
    <AuthMessage message={{ title: 'VED cannot be reached right now.', text: 'Try again in a few minutes. Your saved work is safe.' }}/>
    <Button className="min-h-12.5 w-full text-[17px]" onClick={onRetry}>Try again</Button>
    <a href="#/" className="self-start py-1.5 font-semibold underline underline-offset-3">Back to the home page</a>
  </AuthLayout>
}
