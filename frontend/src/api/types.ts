// Types mirror API_CONTRACT.md v1 (r4) sections 1-3. Do not add fields that the contract does not define.

export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED'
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
  /** Set only while status is PENDING: the moment the unconfirmed hold releases the room. */
  holdExpiresAt: string | null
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

// CSV import (API_CONTRACT 4.12; commit and GET shapes taken from backend/src/routes/imports.ts)
export type ImportRowResult = 'VALID' | 'INVALID' | 'IMPORTED' | 'FAILED'

export interface ImportRow {
  rowNumber: number
  result: ImportRowResult
  errors: string[]
  /** Only returned by GET /api/imports/:batchId (server text, English). */
  message?: string | null
  reservationId?: number | null
}

export interface ImportPreview {
  batchId: number
  fileName: string
  totalRows: number
  validRows: number
  invalidRows: number
  rows: ImportRow[]
}

export interface ImportCommit {
  batchId: number
  fileName: string
  status: 'COMMITTED'
  totalRows: number
  importedRows: number
  failedRows: number
  rows: ImportRow[]
}

export interface ImportBatch {
  batchId: number
  fileName: string
  status: 'PREVIEWED' | 'COMMITTED'
  totalRows: number
  importedRows: number
  failedRows: number
  createdAt: string
  committedAt: string | null
  rows: ImportRow[]
}

// Accounting (API_CONTRACT 4.14; shapes frozen by the Lead — do not add fields)

export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER'

export interface Payment {
  id: number
  paymentNo: string
  reservationId: number
  reservationCode: string
  guestName: string
  roomNumber: string
  amount: Money
  method: PaymentMethod
  paidAt: string
  receiptIssued: boolean
  receiptNo: string | null
  receiptIssuedAt: string | null
  createdAt: string
}

/** Row of GET /api/accounting/due?date=YYYY-MM-DD — money fields are decimal strings. */
export interface DueRow {
  reservationId: number
  reservationCode: string
  guestName: string
  roomNumber: string
  roomTypeCode: RoomTypeCode
  checkIn: DateString
  checkOut: DateString
  checkinAt: string | null
  nights: number
  totalAmount: Money
  paidAmount: Money
  balance: Money
  status: 'PAID' | 'UNPAID'
  lastPaymentId: number | null
  receiptIssued: boolean
  receiptNo: string | null
}

export interface AccountingTotals {
  collected: Money
  receiptsIssued: number
  paymentsCount: number
  uncollected: Money
}

export interface AccountingDeltas {
  collectedPct: number | null
  receiptsPct: number | null
}

export interface MethodTotal {
  method: PaymentMethod
  count: number
  total: Money
}

export interface MonthPoint {
  month: string
  revenue: Money
  receipts: number
  bookings: number
  occupancyPct: number
}

export interface AccountingSummary {
  from: DateString
  to: DateString
  prevFrom: DateString
  prevTo: DateString
  currency: 'THB'
  totals: AccountingTotals
  deltas: AccountingDeltas
  byMethod: MethodTotal[]
  byMonth: MonthPoint[]
  recent: Payment[]
}

// Monthly occupancy & revenue report (API_CONTRACT 4.13)
export type ReportMode = 'BOOKED' | 'STAYED'

export interface MonthlyReportSummary {
  sellableRooms: number
  capacityRoomNights: number
  roomNightsSold: number
  occupancyPct: number
  revenue: string
  adr: string
  revpar: string
  reservationCount: number
  cancelledCount: number
}

export interface MonthlyReportRoomType {
  code: RoomTypeCode
  name: string
  basePrice: string
  sellableRooms: number
  capacityRoomNights: number
  roomNightsSold: number
  occupancyPct: number
  revenue: string
  adr: string
}

export interface MonthlyReportDay {
  date: string
  occupiedRooms: number
  sellableRooms: number
  occupancyPct: number
  revenue: string
  arrivals: number
  departures: number
}

export interface MonthlyReport {
  month: string
  monthStart: string
  nextMonthStart: string
  daysInMonth: number
  mode: ReportMode
  summary: MonthlyReportSummary
  byRoomType: MonthlyReportRoomType[]
  daily: MonthlyReportDay[]
}
