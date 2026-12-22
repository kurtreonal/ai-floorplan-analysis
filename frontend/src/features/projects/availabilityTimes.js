import { localToday } from './projectIntake.js'

const time = value => value.toLocaleTimeString([], { timeStyle: 'short' })
const day = value => value.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })

// "Wed, Jan 6, 2027, 9:00 AM – 12:00 PM"; the end shows its own date only when it differs.
export function timeRange(startsAt, endsAt) {
  const start = new Date(startsAt), end = new Date(endsAt)
  return `${day(start)}, ${time(start)} – ${localToday(start) === localToday(end) ? '' : `${day(end)}, `}${time(end)}`
}

export function lastDay(days, now = new Date()) {
  return localToday(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))
}
