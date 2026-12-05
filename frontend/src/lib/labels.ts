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

export const SOURCE_ORDER: readonly ReservationSource[] = [
  'DIRECT',
  'AGODA',
  'BOOKING_COM',
  'MANUAL',
  'WALK_IN',
  'EXCEL_IMPORT',
]

export const SOURCE_LABEL: Record<ReservationSource, string> = {
  DIRECT: 'หน้าเว็บโรงแรม',
  AGODA: 'Agoda',
  BOOKING_COM: 'Booking.com',
  MANUAL: 'จองผ่าน รร. (เคาน์เตอร์)',
  WALK_IN: 'วอล์กอิน (Walk-in)',
  EXCEL_IMPORT: 'นำเข้า Excel',
}

export const SOURCE_BAR_CLASS: Record<ReservationSource, string> = {
  DIRECT: 'bg-brand',
  AGODA: 'bg-info',
  BOOKING_COM: 'bg-past-ink',
  MANUAL: 'bg-warn',
  WALK_IN: 'bg-book-ink',
  EXCEL_IMPORT: 'bg-ink-mute',
}
