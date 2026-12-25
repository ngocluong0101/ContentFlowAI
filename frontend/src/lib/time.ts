/**
 * Timezone conversion. The API speaks UTC; people think in their configured timezone, which may
 * differ from the browser's. "Wall" strings look like 2026-12-25T20:00.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
const formatters = new Map<string, Intl.DateTimeFormat>()

function parts(date: Date, zone: string): Record<string, string> {
  let formatter = formatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatters.set(zone, formatter)
  }
  return Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]))
}

export function toWall(value: string | Date, zone: string): string {
  const p = parts(new Date(value), zone)
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

function offsetMs(instant: number, zone: string): number {
  const p = parts(new Date(instant), zone)
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return asUtc - Math.floor(instant / 1000) * 1000
}

/** Wall time in `zone` to a UTC ISO string. The second pass corrects days when the clock changes. */
export function wallToIso(wall: string, zone: string): string {
  const naive = Date.parse(`${wall.slice(0, 16)}:00Z`)
  const first = naive - offsetMs(naive, zone)
  return new Date(naive - offsetMs(first, zone)).toISOString()
}

export function addDays(wall: string, days: number): string {
  return new Date(Date.parse(`${wall.slice(0, 16)}:00Z`) + days * 86_400_000).toISOString().slice(0, 16)
}

export function addMinutes(wall: string, minutes: number): string {
  return new Date(Date.parse(`${wall.slice(0, 16)}:00Z`) + minutes * 60_000).toISOString().slice(0, 16)
}

/** Monday is 0, matching the posting slots in the API. */
export const weekday = (wall: string) => (new Date(`${wall.slice(0, 10)}T00:00:00Z`).getUTCDay() + 6) % 7

/** The next occurrences of a reusable slot after `now`. */
export function nextSlots(slot: { time: string; weekdays: number[] }, now: Date, zone: string, count = 1): string[] {
  const current = toWall(now, zone)
  const found: string[] = []
  for (let day = 0; day < 60 && found.length < count; day++) {
    const wall = `${addDays(current, day).slice(0, 10)}T${slot.time}`
    if (wall > current && slot.weekdays.includes(weekday(wall))) found.push(wall)
  }
  return found
}

export function formatDateTime(value: string | null | undefined, zone: string): string {
  if (!value) return '—'
  const [date, time] = toWall(value, zone).split('T')
  const [year, month, day] = date.split('-')
  return `${time} ${day}/${month}/${year}`
}

export function fromNow(value: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(value) - now) / 1000)
  const relative = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' })
  const size = Math.abs(seconds)
  if (size < 60) return relative.format(seconds, 'second')
  if (size < 3600) return relative.format(Math.round(seconds / 60), 'minute')
  if (size < 86_400) return relative.format(Math.round(seconds / 3600), 'hour')
  return relative.format(Math.round(seconds / 86_400), 'day')
}
