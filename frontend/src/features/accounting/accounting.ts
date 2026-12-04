// Pure helpers for the Accounting page: everything testable without React or fetch.
import type { Payment } from '../../api/types'
import { addDays } from '../../lib/date'

export type PeriodDays = 7 | 30 | 90

/** Range for a period tab: todayAtHotel()−(days−1) … todayAtHotel(). */
export function periodRange(days: PeriodDays, today: string): { from: string; to: string } {
  return { from: addDays(today, -(days - 1)), to: today }
}

/** Whole nights between two calendar dates. */
function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000)
}

/** The previous window of the same length, immediately before `from`. */
export function previousRange(from: string, to: string): { prevFrom: string; prevTo: string } {
  const days = Math.max(1, nightsBetween(from, to))
  return { prevFrom: addDays(from, -days), prevTo: addDays(from, -1) }
}

/**
 * Short Thai Buddhist-era date, e.g. "24 ธ.ค. 2569". Parsed as UTC noon so no
 * timezone can shift the calendar day, formatted in the Buddhist calendar.
 */
export function formatThaiBuddhistShort(value: string): string {
  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('th-TH-u-ca-buddhist', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

/** Short Thai Buddhist month label for chart ticks, e.g. "ธ.ค. 2569" from "2026-12". */
export function monthLabel(month: string): string {
  const date = new Date(`${month}-15T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return month
  return new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { timeZone: 'UTC', month: 'short', year: 'numeric' }).format(date)
}

/**
 * Percent change between two numbers, rounded to 1 decimal; null when it cannot
 * be computed (missing data or division by zero).
 */
export function deltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null
  return Math.round(((current - previous) / previous) * 1000) / 10
}

/** K-abbreviated axis value, e.g. 185000 → "185K", 1200 → "1.2K", 800 → "800". */
export function abbreviateNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  if (Math.abs(value) >= 1000) {
    const k = value / 1000
    const rounded = Math.round(k * 10) / 10
    return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}K`
  }
  return `${Math.round(value)}`
}

/** Decimal-string money → number for chart scaling; null when the shape is not a decimal. */
export function decimalToNumber(value: string): number | null {
  return /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : null
}

const CSV_HEADERS = ['paymentNo', 'reservationCode', 'guestName', 'roomNumber', 'amount', 'method', 'paidAt', 'receiptNo'] as const

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** CSV lines (no BOM — the downloader adds the UTF-8 BOM) for GET /api/payments rows. */
export function paymentsCsv(rows: Payment[]): string {
  const lines = [CSV_HEADERS.join(',')]
  for (const row of rows) {
    const cells = [
      row.paymentNo,
      row.reservationCode,
      row.guestName,
      row.roomNumber,
      row.amount,
      row.method,
      row.paidAt,
      row.receiptNo ?? '',
    ]
    lines.push(cells.map((cell) => csvCell(String(cell))).join(','))
  }
  return lines.join('\r\n')
}

/** UTF-8 BOM + CSV text for the ดาวน์โหลดรายงาน button. */
export function paymentsCsvBlob(rows: Payment[]): Blob {
  return new Blob([`\uFEFF${paymentsCsv(rows)}`], { type: 'text/csv;charset=utf-8' })
}

/** Trigger the browser download of the payments report; returns the suggested filename. */
export function downloadPaymentsCsv(rows: Payment[], from: string, to: string): string {
  const filename = `accounting-${from}_${to}.csv`
  const url = URL.createObjectURL(paymentsCsvBlob(rows))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
  return filename
}
