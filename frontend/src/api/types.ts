// Types mirror API_CONTRACT.md v1 (r2) sections 1-3. Do not add fields that the contract does not define.

export type ReservationStatus = 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED'
export type HousekeepingStatus = 'DIRTY' | 'CLEANING' | 'CLEAN'
export type RoomOperationalStatus = 'ACTIVE' | 'OUT_OF_SERVICE'
export type ReservationSource = 'MANUAL' | 'EXCEL_IMPORT'
export type RoomTypeCode = 'STANDARD' | 'DELUXE' | 'SUITE'

/** Decimal string such as "1800.00". Never do float arithmetic on it. */
export type Money = string
/** Calendar date YYYY-MM-DD. */
export type DateString = string

export interface RoomTypeRef {
  code: RoomTypeCode
  name: string
}

export interface Room {
  id: number
  roomNumber: string
  roomType: RoomTypeRef
  basePrice: Money
  isActive: boolean
  operationalStatus: RoomOperationalStatus
  housekeepingStatus: HousekeepingStatus
}

export interface Reservation {
  id: number
  reservationCode: string
  room: { id: number; roomNumber: string; roomType: string }
  guest: { id: number; fullName: string; phone: string | null; email: string | null }
  guestName: string
  phone: string | null
  email: string | null
  checkIn: DateString
  checkOut: DateString
  nights: number
  guestCount: number
  nightlyRate: Money
  totalAmount: Money
  status: ReservationStatus
  source: ReservationSource
  notes: string | null
  checkinAt: string | null
  checkoutAt: string | null
  createdAt: string
  updatedAt: string
}

/** Item of GET /api/housekeeping/rooms (API_CONTRACT 4.10). Active rooms only. */
export interface HousekeepingRoom {
  id: number
  roomNumber: string
  roomType: RoomTypeRef
  operationalStatus: RoomOperationalStatus
  housekeepingStatus: HousekeepingStatus
  /** Latest housekeeping log time, or null if the room has no log yet. */
  statusChangedAt: string | null
}

export interface PageMeta {
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
}

export interface DataResponse<T> {
  data: T
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> }
  requestId?: string
}
