export const VISIT_TIME_ZONE = 'Europe/Madrid'

const madridClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: VISIT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function visitLocalTime(value) {
  if (!value) return ''
  // Older local records were saved as wall-clock strings.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return value
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : madridClock.format(date).replace(' ', 'T')
}

export function visitInstant(value, existing) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  if (existing && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(existing) && visitLocalTime(existing) === value) {
    return new Date(existing).toISOString()
  }
  const wallTime = Date.parse(value + 'Z')
  for (const hours of [2, 1]) {
    const candidate = new Date(wallTime - hours * 3600000)
    if (visitLocalTime(candidate) === value) return candidate.toISOString()
  }
  return null
}

export function visitDate(value) {
  if (!value) return new Date(NaN)
  return new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? visitInstant(value) || NaN : value)
}

export function formatVisitTime(value, language, options) {
  const date = visitDate(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(language, { ...options, timeZone: VISIT_TIME_ZONE }).format(date)
}
