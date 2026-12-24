import { useId } from 'react'
import { Alert } from '../../components/ui/alert.jsx'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { PageSection } from '../../components/ui/page-section.jsx'
import { ROLE_NAMES } from '../../components/workspaceMenu.js'
import { getAdminHref } from '../../routes/projectRoutes.js'
import { AccountSignInSettings } from './AccountSignInSettings.jsx'
import { useUserPreferences } from './useUserPreferences.js'

const LAYERS = [['blueprint', 'The uploaded plan'], ['walls', 'Walls'], ['symbols', 'Devices'], ['wiring', 'Wiring']]
const option = 'flex min-h-11 cursor-pointer items-center gap-3'

function Choice({ label, options, value, onChange }) {
  const name = useId()
  return <fieldset className="m-0 min-w-0 border-0 p-0">
    <legend className="p-0 text-[15px] leading-snug font-semibold">{label}</legend>
    <div className="flex flex-wrap gap-x-6.5">{options.map(([key, text]) => <label key={key} className={option}>
      <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} className="size-5.5 shrink-0 cursor-pointer accent-foreground focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring"/>{text}
    </label>)}</div>
  </fieldset>
}

/** Your account: the same page for every role. How the app looks is saved in this browser. */
export function AccountPage({ user }) {
  const { preferences, updatePreferences, storageError } = useUserPreferences()
  return <section aria-label="Your account">
    <PageHeading title="Your account"/>
    <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-16"><div>
    <PageSection title="Your details">
      <dl className="m-0 grid grid-cols-[minmax(90px,150px)_minmax(0,1fr)] gap-x-5 gap-y-2.5">
        <dt className="text-muted-foreground">Name</dt><dd className="m-0 wrap-anywhere">{user.display_name || 'Not recorded'}</dd>
        <dt className="text-muted-foreground">Role</dt><dd className="m-0">{ROLE_NAMES[user.role] || user.role}</dd>
      </dl>
      <p className="m-0 text-muted-foreground">Something wrong? {user.role === 'ADMIN' ? <>Change it in <a href={getAdminHref('users')} className="font-semibold text-foreground underline underline-offset-3">People</a>.</>
        : <><a href="#/app/messages?new" className="font-semibold text-foreground underline underline-offset-3">Ask VED</a> to change it.</>}</p>
    </PageSection>
    <PageSection title="Signing in"><AccountSignInSettings/></PageSection>
    </div><div>
    <PageSection title="Appearance">
      <Choice label="Theme" options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as this device']]} value={preferences.theme} onChange={theme => updatePreferences({ theme })}/>
      <Choice label="Lengths on plans" options={[['metric', 'Meters'], ['imperial', 'Feet']]} value={preferences.units} onChange={units => updatePreferences({ units })}/>
      {storageError ? <Alert variant="destructive">{storageError}</Alert> : <p className="m-0 text-muted-foreground">These are saved as you choose, in this browser.</p>}
    </PageSection>
    {user.role !== 'CLIENT' && <PageSection title="Plan editor">
      <label className={option}><Checkbox checked={preferences.snapping} onChange={event => updatePreferences({ snapping: event.target.checked })}/>Snap to lines and devices while drawing</label>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="p-0 text-[15px] leading-snug font-semibold">Show when a plan opens</legend>
        <div className="flex flex-wrap gap-x-6.5">{LAYERS.map(([key, text]) => <label key={key} className={option}><Checkbox checked={preferences[key]} onChange={event => updatePreferences({ [key]: event.target.checked })}/>{text}</label>)}</div>
      </fieldset>
    </PageSection>}
    </div></div>
  </section>
}
