import type { MonthlyReport } from '../../api/types'
import { todayAtHotel } from '../../lib/date'
import { SOURCE_LABEL } from '../../lib/labels'

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

/** เดือนตามปฏิทินปัจจุบันที่โรงแรม (Asia/Bangkok, PRODUCT.md 5.2) ในรูปแบบ YYYY-MM */
export function currentMonthAtHotel(now?: Date): string {
  return todayAtHotel(now).slice(0, 7)
}

/** เป็นจริงเฉพาะสตริง YYYY-MM ที่เดือน 01..12 */
export function isValidMonth(value: string): boolean {
  return MONTH_RE.test(value)
}

/** เลื่อนสตริง YYYY-MM ด้วย deltaMonths อย่างปลอดภัยใน UTC โดยไม่ให้เขตเวลาเบราว์เซอร์เพี้ยน */
export function shiftMonth(month: string, deltaMonths: number): string {
  const m = MONTH_RE.exec(month)
  if (!m) throw new Error(`Invalid month: ${month}`)
  const year = Number(m[1])
  const monthIndex = Number(m[2]) - 1
  const date = new Date(Date.UTC(year, monthIndex + deltaMonths, 1))
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

/** เดือนแบบไทยเต็ม + ปี (th-TH, UTC เช่น "ธันวาคม 2569") */
export function formatMonthTitle(month: string): string {
  const m = MONTH_RE.exec(month)
  if (!m) return month
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1))
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function escapeCsvCell(value: string | number): string {
  const text = String(value)
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

function csvRow(cells: Array<string | number>): string {
  return cells.map(escapeCsvCell).join(',')
}

/**
 * สร้าง CSV แบบ UTF-8 ที่ Excel เปิดได้ (มี UTF-8 BOM "\uFEFF" ข้อความไทยจึงเปิดใน Microsoft Excel ได้สวย)
 * ประกอบด้วยสรุป KPI รายเดือน แยกตามประเภทห้อง และอนุกรมอัตราการเข้าพัก/รายได้รายวัน
 */
export function buildMonthlyReportCsv(report: MonthlyReport): string {
  const modeLabel =
    report.mode === 'BOOKED'
      ? 'BOOKED (ตามการจองทั้งหมดที่ไม่ยกเลิก)'
      : 'STAYED (เฉพาะรายการที่เช็คอิน/เช็คเอาท์จริง)'

  const lines: string[] = [
    csvRow(['เดือน', report.month]),
    csvRow(['โหมดรายงาน', modeLabel]),
    csvRow(['ห้องพร้อมขาย', report.summary.sellableRooms]),
    csvRow(['คืนห้องพร้อมขายทั้งหมด', report.summary.capacityRoomNights]),
    csvRow(['คืนห้องที่ขายได้', report.summary.roomNightsSold]),
    csvRow(['อัตราการเข้าพัก (%)', report.summary.occupancyPct.toFixed(2)]),
    csvRow(['รายได้ค่าห้องรวม (THB)', report.summary.revenue]),
    csvRow(['ราคาเฉลี่ยต่อคืน ADR (THB)', report.summary.adr]),
    csvRow(['RevPAR (THB)', report.summary.revpar]),
    csvRow(['จำนวนการจอง', report.summary.reservationCount]),
    csvRow(['การจองที่ยกเลิก', report.summary.cancelledCount]),
    '',
    csvRow(['สรุปแยกตามประเภทห้อง']),
    csvRow([
      'รหัสประเภท',
      'ชื่อประเภท',
      'ราคาตั้งต้น',
      'ห้องพร้อมขาย',
      'คืนห้องทั้งหมด',
      'คืนที่ขายได้',
      'อัตราการเข้าพัก (%)',
      'ADR (THB)',
      'รายได้รวม (THB)',
    ]),
    ...report.byRoomType.map((rt) =>
      csvRow([
        rt.code,
        rt.name,
        rt.basePrice,
        rt.sellableRooms,
        rt.capacityRoomNights,
        rt.roomNightsSold,
        rt.occupancyPct.toFixed(2),
        rt.adr,
        rt.revenue,
      ]),
    ),
    '',
    csvRow(['รายละเอียดรายวัน']),
    csvRow([
      'วันที่',
      'ห้องที่มีผู้เข้าพัก',
      'ห้องพร้อมขาย',
      'อัตราการเข้าพัก (%)',
      'แขกเช็คอิน',
      'แขกเช็คเอาท์',
      'รายได้รายวัน (THB)',
    ]),
    ...report.daily.map((day) =>
      csvRow([
        day.date,
        day.occupiedRooms,
        day.sellableRooms,
        day.occupancyPct.toFixed(2),
        day.arrivals,
        day.departures,
        day.revenue,
      ]),
    ),
  ]

  if (report.bySource && report.bySource.length > 0) {
    lines.push(
      '',
      csvRow(['สรุปแยกตามช่องทางการจอง']),
      csvRow([
        'ช่องทาง',
        'รหัสช่องทาง',
        'จำนวนการจอง',
        'คืนที่ขายได้',
        'ADR (THB)',
        'รายได้รวม (THB)',
        'สัดส่วน (%)',
      ]),
      ...report.bySource.map((src) =>
        csvRow([
          SOURCE_LABEL[src.source] ?? src.source,
          src.source,
          src.reservationCount,
          src.roomNightsSold,
          src.adr,
          src.revenue,
          src.revenueSharePct.toFixed(2),
        ]),
      ),
    )
  }

  return `\uFEFF${lines.join('\n')}`
}

/** สั่งให้เบราว์เซอร์ดาวน์โหลดไฟล์ CSV รายงานรายเดือน แล้วคืน object URL ชั่วคราว */
export function downloadMonthlyReportCsv(report: MonthlyReport): void {
  const csv = buildMonthlyReportCsv(report)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `mini-pms-report-${report.month}-${report.mode.toLowerCase()}.csv`
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    URL.revokeObjectURL(url)
  }
}
