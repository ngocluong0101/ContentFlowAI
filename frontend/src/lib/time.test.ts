/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatDuration, formatVnd, parseClock } from './format'
import { nextSlots, toWall, wallToIso, weekday } from './time'

const VN = 'Asia/Ho_Chi_Minh'

test('converts between UTC and wall time', () => {
  assert.equal(toWall('2026-12-25T17:30:00Z', VN), '2026-12-26T00:30')
  assert.equal(wallToIso('2026-12-26T00:30', VN), '2026-12-25T17:30:00.000Z')
})

test('round-trips in a zone with daylight saving', () => {
  for (const wall of ['2026-03-08T01:59', '2026-03-08T03:01', '2026-07-01T12:00', '2026-11-01T03:00'])
    assert.equal(toWall(wallToIso(wall, 'America/New_York'), 'America/New_York'), wall)
})

test('finds the next reusable slots', () => {
  assert.equal(weekday('2026-12-25T10:00'), 4)
  const now = new Date('2026-12-25T13:30:00Z') // Friday 20:30 in Vietnam
  assert.deepEqual(nextSlots({ time: '20:00', weekdays: [4, 5] }, now, VN, 2), ['2026-12-26T20:00', '2027-01-01T20:00'])
})

test('formats and parses clocks', () => {
  assert.equal(formatDuration(3725.4), '1:02:05')
  assert.equal(parseClock('1:02.5'), 62.5)
  assert.equal(parseClock('90'), 90)
  assert.equal(parseClock('a:b'), null)
  assert.equal(formatVnd(null), '—')
})
