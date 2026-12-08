// ชนิดข้อมูลสะท้อน API_CONTRACT.md v1 (r4) ข้อ 1-3 ห้ามเพิ่มฟิลด์ที่สัญญาไม่ได้กำหนด

export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED'
export type HousekeepingStatus = 'DIRTY' | 'CLEANING' | 'CLEAN'
export type RoomOperationalStatus = 'ACTIVE' | 'OUT_OF_SERVICE'
export type ReservationSource = 'MANUAL' | 'WALK_IN' | 'DIRECT' | 'AGODA' | 'BOOKING_COM' | 'EXCEL_IMPORT'
export type RoomTypeCode = 'STANDARD' | 'DELUXE' | 'SUITE'

/** สตริงทศนิยม เช่น "1800.00" ห้ามคำนวณเลขทศนิยมลอยตัวบนค่านี้เด็ดขาด */
export type Money = string
/** วันที่ตามปฏิทิน รูปแบบ YYYY-MM-DD */
export type DateString = string

export interface RoomType {
  id: number
  code: RoomTypeCode
  name: string
  /** ราคาพื้นฐานต่อคืนของประเภทห้อง (สตริงทศนิยม เช่น "1800.00") */
  basePrice: Money
  /** จำนวนแขกสูงสุดที่ประเภทห้องนี้รองรับ (ค่าตั้งต้นของห้องในประเภท) */
  maxGuests: number
}

export interface RoomTypeRef {
  code: RoomTypeCode
  name: string
}

export interface Room {
  id: number
  roomNumber: string
  /** id ของประเภทห้อง (สำหรับเปลี่ยนประเภทในหน้าจัดการห้อง) */
  roomTypeId: number
  roomType: RoomTypeRef
  basePrice: Money
  /** จำนวนแขกสูงสุดที่ห้องนี้รองรับ (ตั้งทับค่าของประเภทห้องได้) */
  maxGuests: number
  isActive: boolean
  operationalStatus: RoomOperationalStatus
  housekeepingStatus: HousekeepingStatus
}

/** รายการจาก GET /api/rooms/available (API_CONTRACT 4.5) — มีเฉพาะฟิลด์ที่สัญญากำหนด */
export interface AvailableRoom {
  id: number
  roomNumber: string
  basePrice: Money
  housekeepingStatus: HousekeepingStatus
  /** ความจุสูงสุดของห้อง (BE ส่ง max_guests หลัง F4) — ไม่มี = ข้ามการเตือนความจุ */
  maxGuests?: number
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
  externalBookingId?: string | null
  notes: string | null
  checkinAt: string | null
  /** กำหนดเฉพาะตอนสถานะเป็น PENDING: เวลาที่การถือห้องที่ยังไม่ยืนยันจะคืนห้อง */
  holdExpiresAt: string | null
  checkoutAt: string | null
  createdAt: string
  updatedAt: string
}

/** รายการจาก GET /api/housekeeping/rooms (API_CONTRACT 4.10) เฉพาะห้องที่ใช้งานอยู่ */
export interface HousekeepingRoom {
  id: number
  roomNumber: string
  roomType: RoomTypeRef
  operationalStatus: RoomOperationalStatus
  housekeepingStatus: HousekeepingStatus
  /** เวลาล็อกแม่บ้านล่าสุด หรือ null ถ้าห้องนี้ยังไม่มีล็อก */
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

// นำเข้า CSV (API_CONTRACT 4.12; รูปร่าง commit และ GET มาจาก backend/src/routes/imports.ts)
export type ImportRowResult = 'VALID' | 'INVALID' | 'IMPORTED' | 'FAILED'

export interface ImportRow {
  rowNumber: number
  result: ImportRowResult
  errors: string[]
  /** ส่งกลับเฉพาะจาก GET /api/imports/:batchId (ข้อความจากเซิร์ฟเวอร์ เป็นภาษาอังกฤษ) */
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

// บัญชี (API_CONTRACT 4.14; รูปร่างถูกล็อกโดย Lead — ห้ามเพิ่มฟิลด์)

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

/** แถวของ GET /api/accounting/due?date=YYYY-MM-DD — ฟิลด์เงินเป็นสตริงทศนิยม */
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

export interface AccountingSourceRow {
  source: ReservationSource
  bookingCount: number
  bookedTotal: Money
  paymentCount: number
  collected: Money
  uncollected: Money
  sharePct: number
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
  bySource?: AccountingSourceRow[]
  byMonth: MonthPoint[]
  recent: Payment[]
}

// รายงานอัตราการเข้าพักและรายได้รายเดือน (API_CONTRACT 4.13)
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

export interface MonthlyReportSource {
  source: ReservationSource
  reservationCount: number
  roomNightsSold: number
  revenue: string
  adr: string
  revenueSharePct: number
}

export interface MonthlyReport {
  month: string
  monthStart: string
  nextMonthStart: string
  daysInMonth: number
  mode: ReportMode
  summary: MonthlyReportSummary
  byRoomType: MonthlyReportRoomType[]
  bySource?: MonthlyReportSource[]
  daily: MonthlyReportDay[]
}

// ช่องทาง OTA — Agoda / Booking.com (API_CONTRACT 4.15, ADR-027)
export type OtaChannelCode = 'AGODA' | 'BOOKING_COM'
export type OtaChannelMode = 'LIVE_READY' | 'SANDBOX_SIMULATION'
export type OtaSyncDirection = 'INBOUND_BOOKING' | 'INBOUND_CANCEL' | 'OUTBOUND_AVAILABILITY'
export type OtaSyncStatus = 'SUCCESS' | 'CONFLICT' | 'FAILED' | 'SKIPPED'

export interface OtaRoomMapping {
  roomTypeId: number
  roomTypeCode?: RoomTypeCode
  roomTypeName?: string
  externalRoomTypeId: string
  externalRatePlanId: string | null
}

export interface OtaChannel {
  id?: number
  code: OtaChannelCode
  name?: string
  apiKeyConfigured: boolean
  webhookSecretConfigured: boolean
  mode: OtaChannelMode
  enabled: boolean
  propertyId: string | null
  roomMappings: OtaRoomMapping[]
  reservationCount: number
  lastSyncAt: string | null
  lastSyncStatus: string | null
  updatedAt?: string
}

export interface OtaSyncLog {
  id: number
  channelCode: OtaChannelCode
  channelName?: string
  direction: OtaSyncDirection
  status: OtaSyncStatus
  externalBookingId: string | null
  reservationId: number | null
  summary: string
  errorCode: string | null
  createdAt: string
}

export interface OtaSyncResult {
  channel: OtaChannelCode
  mode: 'LIVE' | 'SIMULATED'
  status: OtaSyncStatus
  daysSynced?: number
  summary: string
  syncedAt: string
}

export interface OtaWebhookResult {
  event?: 'BOOKING_CREATED' | 'BOOKING_CANCELLED'
  deduplicated?: boolean
  reservation?: Reservation
  message?: string
}
