import { ApiError } from '../api/client'
import type { HousekeepingStatus } from '../api/types'
import { HOUSEKEEPING_LABEL } from './labels'

const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบว่า backend ทำงานอยู่แล้วลองใหม่',
  VALIDATION_ERROR: 'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่',
  INVALID_DATE_RANGE: 'วันเช็คเอาท์ต้องหลังวันเช็คอิน',
  RESERVATION_CONFLICT: 'ห้องนี้ไม่ว่างในช่วงวันที่เลือก กรุณาเลือกห้องหรือวันใหม่',
  ROOM_NOT_READY: 'ห้องยังไม่พร้อมเช็คอิน',
  ROOM_NOT_BOOKABLE: 'ห้องนี้ปิดให้บริการหรือปิดซ่อม จองไม่ได้',
  ROOM_NOT_FOUND: 'ไม่พบห้อง',
  RESERVATION_NOT_FOUND: 'ไม่พบการจอง',
  RESERVATION_NOT_EDITABLE: 'แก้ไขได้เฉพาะการจองที่ยังเป็น CONFIRMED',
  INVALID_STATUS_TRANSITION: 'เปลี่ยนสถานะนี้ไม่ได้จากสถานะปัจจุบัน',
  IMPORT_BATCH_NOT_FOUND: 'ไม่พบรอบการนำเข้า',
  IMPORT_BATCH_ALREADY_COMMITTED: 'รอบนำเข้านี้ยืนยันไปแล้ว',
  FILE_TOO_LARGE: 'ไฟล์ใหญ่เกินกำหนด',
  UNSUPPORTED_FILE_TYPE: 'รองรับเฉพาะไฟล์ .csv',
  INTERNAL_ERROR: 'เซิร์ฟเวอร์ขัดข้อง กรุณาลองใหม่อีกครั้ง',
}

/** Thai message for an error code; falls back to the server message, then a generic text. */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) return MESSAGES[err.code] ?? err.message
  return 'เกิดข้อผิดพลาดที่ไม่คาดคิด'
}

/** Thai text for a row-level error code; unknown codes are shown as the raw code. */
export function describeCode(code: string): string {
  return MESSAGES[code] ?? code
}

export function isApiError(err: unknown, code: string): err is ApiError {
  return err instanceof ApiError && err.code === code
}

/** Codes that mean the booking changed under the user; the lists must reload and the message must outlive the row. */
export function isStaleReservationError(err: unknown): boolean {
  return err instanceof ApiError && (err.code === 'INVALID_STATUS_TRANSITION' || err.code === 'RESERVATION_NOT_FOUND')
}

/**
 * Text for a failed status change. ROOM_NOT_READY carries the room number and cleanliness in error.details
 * (API_CONTRACT 4.9); show them, not a generic text. Everything else goes through describeError.
 */
export function describeStatusError(err: unknown, fallbackRoomNumber: string): string {
  if (err instanceof ApiError && err.code === 'ROOM_NOT_READY') {
    const roomNumber = typeof err.details.roomNumber === 'string' ? err.details.roomNumber : fallbackRoomNumber
    const hk = err.details.housekeepingStatus
    const state = typeof hk === 'string' && hk in HOUSEKEEPING_LABEL ? HOUSEKEEPING_LABEL[hk as HousekeepingStatus] : 'ไม่ทราบสถานะ'
    return `เช็คอินไม่ได้: ห้อง ${roomNumber} ยังไม่พร้อม (ความสะอาด: ${state}) การจองยังเป็น “จองแล้ว”`
  }
  return describeError(err)
}
