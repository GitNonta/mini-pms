// ตัวช่วยบริสุทธิ์ของหน้าบัญชี: ทุกอย่างทดสอบได้โดยไม่ต้องใช้ React หรือ fetch
import type { Payment } from '../../api/types'
import { addDays } from '../../lib/date'

export type PeriodDays = 7 | 30 | 90

/** ช่วงของแท็บช่วงเวลา: todayAtHotel()−(days−1) … todayAtHotel() */
export function periodRange(days: PeriodDays, today: string): { from: string; to: string } {
  return { from: addDays(today, -(days - 1)), to: today }
}

/** จำนวนคืนเต็มระหว่างสองวันตามปฏิทิน */
function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000)
}

/** หน้าต่างก่อนหน้าที่ยาวเท่ากัน อยู่ติดก่อน `from` พอดี */
export function previousRange(from: string, to: string): { prevFrom: string; prevTo: string } {
  const days = Math.max(1, nightsBetween(from, to))
  return { prevFrom: addDays(from, -days), prevTo: addDays(from, -1) }
}

/**
 * วันที่สั้นแบบพุทธศักราชไทย เช่น "24 ธ.ค. 2569" แปลงเป็นเที่ยง UTC เพื่อไม่ให้
 * เขตเวลาใดขยับวันตามปฏิทินได้ แล้วจัดรูปแบบตามปฏิทินพุทธ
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

/** ป้ายเดือนสั้นแบบพุทธศักราชไทยสำหรับขีดแกนกราฟ เช่น "ธ.ค. 2569" จาก "2026-12" */
export function monthLabel(month: string): string {
  const date = new Date(`${month}-15T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return month
  return new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { timeZone: 'UTC', month: 'short', year: 'numeric' }).format(date)
}

/**
 * เปอร์เซ็นต์การเปลี่ยนแปลงระหว่างสองจำนวน ปัดทศนิยม 1 ตำแหน่ง; null เมื่อคำนวณไม่ได้
 * (ข้อมูลหายหรือหารด้วยศูนย์)
 */
export function deltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null
  return Math.round(((current - previous) / previous) * 1000) / 10
}

/** ค่าแกนย่อด้วย K เช่น 185000 → "185K", 1200 → "1.2K", 800 → "800" */
export function abbreviateNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  if (Math.abs(value) >= 1000) {
    const k = value / 1000
    const rounded = Math.round(k * 10) / 10
    return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}K`
  }
  return `${Math.round(value)}`
}

/** เงินแบบสตริงทศนิยม → ตัวเลขสำหรับสเกลกราฟ; null เมื่อรูปแบบไม่ใช่ทศนิยม */
export function decimalToNumber(value: string): number | null {
  return /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : null
}

const CSV_HEADERS = ['paymentNo', 'reservationCode', 'guestName', 'roomNumber', 'amount', 'method', 'paidAt', 'receiptNo'] as const

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** บรรทัด CSV (ไม่มี BOM — ตัวดาวน์โหลดเติม UTF-8 BOM เอง) สำหรับแถวจาก GET /api/payments */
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

/** UTF-8 BOM + ข้อความ CSV สำหรับปุ่ม ดาวน์โหลดรายงาน */
export function paymentsCsvBlob(rows: Payment[]): Blob {
  return new Blob([`\uFEFF${paymentsCsv(rows)}`], { type: 'text/csv;charset=utf-8' })
}

/** สั่งให้เบราว์เซอร์ดาวน์โหลดรายงานการชำระเงิน และคืนชื่อไฟล์ที่แนะนำ */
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
