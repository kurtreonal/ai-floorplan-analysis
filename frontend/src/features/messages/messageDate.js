const sameDay = (one, other) => one.toDateString() === other.toDateString()

/** "Today", or the date, with the year when it is another one. The server sends local time without a zone. */
export function messageDay(value, now = new Date()) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return 'No date'
  if (sameDay(date, now)) return 'Today'
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

export function messageTime(value, now) {
  const day = messageDay(value, now)
  return day === 'No date' ? day : `${day}, ${new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
}
