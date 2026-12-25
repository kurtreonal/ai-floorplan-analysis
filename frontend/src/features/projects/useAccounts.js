import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'

/** People who can be put on a project: they have a username and their account is on. Null while loading. */
export function useAccounts(role) {
  const [accounts, setAccounts] = useState(null), [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const load = () => workflowRequest('/admin/accounts', { signal: controller.signal }).then(rows => { setAccounts(rows); setError('') }).catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) })
    load(); window.addEventListener('ved:accounts-changed', load)
    return () => { controller.abort(); window.removeEventListener('ved:accounts-changed', load) }
  }, [])
  return { people: accounts && accounts.filter(person => person.role === role && !person.disabled && person.username), error }
}
