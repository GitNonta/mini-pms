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

/** ข้อความไทยสำหรับรหัสข้อผิดพลาด ถ้าไม่มีใช้ข้อความจากเซิร์ฟเวอร์ แล้วจึงใช้ข้อความกลาง ๆ */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) return MESSAGES[err.code] ?? err.message
  return 'เกิดข้อผิดพลาดที่ไม่คาดคิด'
}

/** ข้อความไทยสำหรับรหัสข้อผิดพลาดระดับแถว รหัสที่ไม่รู้จักแสดงเป็นรหัสดิบ */
export function describeCode(code: string): string {
  return MESSAGES[code] ?? code
}

export function isApiError(err: unknown, code: string): err is ApiError {
  return err instanceof ApiError && err.code === code
}

/** รหัสที่แปลว่าการจองถูกเปลี่ยนไปใต้ผู้ใช้ รายการต้องโหลดใหม่และข้อความต้องอยู่ต่อกว่าแถว */
export function isStaleReservationError(err: unknown): boolean {
  return err instanceof ApiError && (err.code === 'INVALID_STATUS_TRANSITION' || err.code === 'RESERVATION_NOT_FOUND')
}

/**
 * ข้อความสำหรับการเปลี่ยนสถานะที่ล้มเหลว ROOM_NOT_READY ส่งเลขห้องและความสะอาดมาใน error.details
 * (API_CONTRACT 4.9) ให้แสดงข้อมูลนั้น ไม่ใช่ข้อความกลาง ๆ ที่เหลือใช้ describeError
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
