export function mailDate(value, compact = false) {
  if (!value) return 'Date not recorded'
  // The database stores local time without a zone, so it must not be read as UTC.
  const date = new Date(value)
  return date.toLocaleString(undefined, compact ? { month: 'short', day: 'numeric' } : { dateStyle: 'medium', timeStyle: 'short' })
}
