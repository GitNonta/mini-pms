import type { HousekeepingStatus, ReservationStatus, RoomOperationalStatus } from '../api/types'

// Reservation, housekeeping and operational status are separate domains (ADR-005); each has its own label set.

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
