export function mailDate(value, compact = false) {
  if (!value) return 'Date not recorded'
  const date = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z')
  return date.toLocaleString(undefined, compact ? { month: 'short', day: 'numeric' } : { dateStyle: 'medium', timeStyle: 'short' })
}
