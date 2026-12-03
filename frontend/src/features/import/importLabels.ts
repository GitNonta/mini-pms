import type { ImportRowResult } from '../../api/types'
import { describeCode } from '../../lib/errors'

export const MAX_BYTES = 2 * 1024 * 1024

/** Client-side checks that mirror the backend (.csv name, at most 2 MB). Returns a Thai message or null. */
export function checkFile(file: File): string | null {
  if (!/\.csv$/i.test(file.name)) return 'รองรับเฉพาะไฟล์ .csv เท่านั้น'
  if (file.size > MAX_BYTES) return 'ไฟล์ใหญ่เกิน 2 MB กรุณาแบ่งไฟล์แล้วลองใหม่'
  return null
}

export const RESULT_LABEL: Record<ImportRowResult, { symbol: string; text: string }> = {
  VALID: { symbol: '✓', text: 'ผ่าน' },
  INVALID: { symbol: '✕', text: 'ไม่ผ่าน' },
  IMPORTED: { symbol: '✓', text: 'นำเข้าแล้ว' },
  FAILED: { symbol: '✕', text: 'นำเข้าไม่สำเร็จ' },
}

// Row-level reasons. The preview response carries codes only (no message), so VALIDATION_ERROR is described broadly.
const ROW_REASONS: Record<string, string> = {
  ROOM_NOT_FOUND: 'ไม่พบเลขห้องนี้ในระบบ',
  VALIDATION_ERROR: 'ข้อมูลไม่ถูกต้อง (ชื่อแขกว่าง วันที่ไม่ใช่ YYYY-MM-DD จำนวนแขก หรือสถานะ)',
  INVALID_DATE_RANGE: 'วันเช็คเอาท์ต้องหลังวันเช็คอิน',
  RESERVATION_CONFLICT: 'ห้องไม่ว่างในช่วงวันที่นี้ (ชนกับการจองเดิมหรือแถวอื่นในไฟล์)',
  ROOM_NOT_BOOKABLE: 'ห้องนี้ปิดให้บริการหรือปิดซ่อม จองไม่ได้',
}

export function rowReason(code: string): string {
  return ROW_REASONS[code] ?? describeCode(code)
}
