// Stay dates are calendar dates (YYYY-MM-DD), not timestamps (ADR-003). Everything here works on plain strings
// or UTC midnight so the browser's timezone can never shift a date.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/** True only for real calendar dates, e.g. rejects 2026-13-45 and 2026-02-30. */
export function isValidDate(value: string): boolean {
  const m = DATE_RE.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

function toUtc(value: string): number {
  if (!isValidDate(value)) throw new Error(`Invalid date: ${value}`)
  const m = DATE_RE.exec(value)!
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(value: string, days: number): string {
  return fromUtc(toUtc(value) + days * 86_400_000)
}

/** Whole nights between two dates, for display only; the server is the source of truth for nights and totals. */
export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((toUtc(checkOut) - toUtc(checkIn)) / 86_400_000)
}

/** Today's calendar date at the hotel (Asia/Bangkok, PRODUCT.md 5.2), independent of the browser timezone. */
export function todayAtHotel(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(toUtc(value)),
  )
}

/** Clock time of an event timestamp in the hotel timezone (events are timestamps; stay dates are not, ADR-003). */
export function formatTimeAtHotel(iso: string, withSeconds = false): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hour12: false,
  }).format(date)
}
