/** Whether an option has every typed word somewhere in its name, its details or its group. */
export function matches({ label, description = '', group = '' }, typed) {
  const all = `${label} ${description} ${group}`.toLocaleLowerCase()
  return typed.toLocaleLowerCase().split(/\s+/).filter(Boolean).every(word => all.includes(word))
}
