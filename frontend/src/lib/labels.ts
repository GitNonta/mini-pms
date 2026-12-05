import type { HousekeepingStatus, ReservationSource, ReservationStatus, RoomOperationalStatus } from '../api/types'

// สถานะการจอง แม่บ้าน และงานปฏิบัติการเป็นคนละโดเมน (ADR-005) แต่ละชุดมีป้ายของตัวเอง

export const RESERVATION_LABEL: Record<ReservationStatus, string> = {
  PENDING: 'รอยืนยัน',
  CONFIRMED: 'จองแล้ว',
  CHECKED_IN: 'เข้าพักอยู่',
  CHECKED_OUT: 'เช็คเอาท์แล้ว',
  CANCELLED: 'ยกเลิก',
}

export const HOUSEKEEPING_LABEL: Record<HousekeepingStatus, string> = {
  DIRTY: 'ยังไม่ทำความสะอาด',
  CLEANING: 'กำลังทำความสะอาด',
  CLEAN: 'สะอาดพร้อมเข้าพัก',
}

export const OPERATIONAL_LABEL: Record<RoomOperationalStatus, string> = {
  ACTIVE: 'เปิดให้บริการ',
  OUT_OF_SERVICE: 'ปิดซ่อม',
}

export const SOURCE_LABEL: Record<ReservationSource, string> = {
  MANUAL: 'หน้าเคาน์เตอร์',
  EXCEL_IMPORT: 'นำเข้า CSV',
  DIRECT: 'จองตรงเว็บ',
  AGODA: 'Agoda',
  BOOKING_COM: 'Booking.com',
}
