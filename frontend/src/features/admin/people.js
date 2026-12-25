// The people who can sign in: words for their accounts, and the form of one account.
import { projectRow } from '../projects/workRows.js'

export const signsIn = person => !person.username ? person.google_linked ? 'Google' : 'Not set up yet' : person.google_linked ? 'Password and Google' : 'Password'
export const firstName = person => person.first_name || person.label.split(' ')[0]

/** The open projects of a Client or a Designer. */
export const projectsOf = (person, projects) => (projects || []).filter(project => (person.role === 'CLIENT' ? project.client_id : project.owner_id) === person.id)
/** How many of a Designer's plans are not drawn yet. */
export const plansToDraw = (person, projects) => projectsOf(person, projects).filter(project => projectRow(project, 'ADMIN').group === 'Designer').length

const FIELDS = ['first_name', 'middle_name', 'last_name', 'email', 'phone_number', 'location', 'username']
export const accountForm = person => ({ role: person?.role || 'CLIENT', password: '', disabled: Boolean(person?.disabled), ...Object.fromEntries(FIELDS.map(key => [key, person?.[key] || ''])) })

export function accountErrors(form, person) {
  const wrong = {}, has = key => form[key].trim()
  if (!has('first_name')) wrong.first_name = 'Enter the first name.'
  if (!has('last_name')) wrong.last_name = 'Enter the last name.'
  if (has('email') && !/^\S+@\S+\.\S+$/.test(has('email'))) wrong.email = 'Enter an email address like name@example.com.'
  if (!/^[+0-9() .-]+$/.test(has('phone_number')) || has('phone_number').replace(/\D/g, '').length < 7) wrong.phone_number = 'Use at least 7 digits.'
  if (!has('location')) wrong.location = 'Enter the location.'
  // Someone who signs in with Google needs no username.
  if ((has('username') || form.password || !person?.google_linked) && !/^[A-Za-z0-9._@+-]{3,}$/.test(has('username'))) wrong.username = 'Use 3 or more letters or numbers, without spaces.'
  if (form.password ? form.password.length < 8 : has('username') && !person?.username) wrong.password = 'Use at least 8 characters.'
  return wrong
}

/** The form as the server takes it. `person` is empty for a new account. */
export const accountBody = (form, person, revision) => ({
  ...Object.fromEntries(FIELDS.map(key => [key, form[key].trim() || null])), role: form.role,
  ...form.password && { password: form.password, confirm_password: form.password }, ...person && { disabled: form.disabled, expected_revision: revision },
})
