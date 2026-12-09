import { expect, it } from 'vitest'
import { formatVisitTime, visitInstant, visitLocalTime } from './visitTime'

it.each([
  ['2026-12-07T15:00', '2026-12-07T14:00:00.000Z'],
  ['2026-07-07T15:00', '2026-07-07T13:00:00.000Z'],
])('round-trips the Madrid wall clock for %s', (wallTime, timestamp) => {
  expect(visitInstant(wallTime)).toBe(timestamp)
  expect(visitLocalTime(timestamp)).toBe(wallTime)
  expect(formatVisitTime(timestamp, 'es', { hour:'2-digit', minute:'2-digit' })).toBe('15:00')
})

it('rejects a skipped clock time and preserves an existing visit in the repeated hour', () => {
  expect(visitInstant('2026-03-29T02:30')).toBeNull()
  expect(visitInstant('2026-10-25T02:30', '2026-10-25T01:30:00Z')).toBe('2026-10-25T01:30:00.000Z')
})
