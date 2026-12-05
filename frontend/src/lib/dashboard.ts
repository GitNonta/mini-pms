import type { HousekeepingStatus, Reservation, ReservationSource, Room, RoomTypeCode } from '../api/types'
import { addDays, isValidDate, nightsBetween } from './date'
import { SOURCE_ORDER } from './labels'
import { multiplyDecimal } from './money'

const DECIMAL_RE = /^(-?)(\d+)(?:\.(\d{1,2}))?$/
const ROOM_TYPE_ORDER: readonly RoomTypeCode[] = ['STANDARD', 'DELUXE', 'SUITE']
const CLEANING_PRIORITY: Record<HousekeepingStatus, number> = {
  DIRTY: 0,
  CLEANING: 1,
  CLEAN: 2,
}

export interface MonthBounds {
  monthStart: string
  nextMonthStart: string
  daysInMonth: number
  monthLabel: string
}

export interface DashboardHousekeepingSummary {
  clean: number
  cleaning: number
  dirty: number
  outOfService: number
}

export interface DashboardMonthlySummary {
  monthLabel: string
  daysInMonth: number
  nightsSold: number
  capacityNights: number
  occupancyPct: number
  revenue: string
  reservationCount: number
}

export interface DashboardRoomTypeSummary {
  code: RoomTypeCode
  name: string
  basePrice: string
  total: number
  sellable: number
  occupiedTonight: number
  availableTonight: number
  needsCleaning: number
}

export interface DashboardForecastDay {
  date: string
  occupied: number
  sellable: number
  pct: number
  arrivals: number
  departures: number
}

export interface DashboardSourceSummary {
  source: ReservationSource
  reservationCount: number
  nightsSold: number
  revenue: string
  sharePct: number
}

export interface DashboardSummary {
  activeRooms: number
  totalRooms: number
  outOfServiceRooms: number
  inactiveRooms: number
  housekeeping: DashboardHousekeepingSummary
  occupiedTonight: number
  availableTonight: number
  occupancyTonightPct: number
  inHouseCount: number
  arrivalsToday: Reservation[]
  arrivalsReadyCount: number
  arrivalsBlockedCount: number
  departuresToday: Reservation[]
  monthly: DashboardMonthlySummary
  bySource: DashboardSourceSummary[]
  byRoomType: DashboardRoomTypeSummary[]
  forecast7Days: DashboardForecastDay[]
  roomsNeedingCleaning: Room[]
}

export interface SummarizeDashboardInput {
  rooms: Room[]
  reservations: Reservation[]
  today: string
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function calcPct(part: number, total: number): number {
  if (total <= 0) return 0
  return round1((part / total) * 100)
}

function compareRoomNumber(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}

/**
 * คืนขอบเขตวันที่ตามปฏิทิน (ปลอดภัยกับ UTC, ADR-003) และป้ายเดือนภาษาไทยของเดือนที่มี `day`
 */
export function monthBounds(day: string): MonthBounds {
  if (!isValidDate(day)) {
    throw new Error(`Invalid date: ${day}`)
  }
  const year = Number(day.slice(0, 4))
  const month = Number(day.slice(5, 7))
  const monthStart = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  const nextMonthStart = `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`
  const daysInMonth = nightsBetween(monthStart, nextMonthStart)
  const monthLabel = new Intl.DateTimeFormat('th-TH', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, 1)))

  return {
    monthStart,
    nextMonthStart,
    daysInMonth,
    monthLabel,
  }
}

function decimalToCents(raw: string): bigint {
  const match = DECIMAL_RE.exec(raw)
  if (!match) return 0n
  const [, sign, whole, frac = ''] = match
  const cents = BigInt(whole + frac.padEnd(2, '0'))
  return sign === '-' ? -cents : cents
}

/**
 * การบวกสตริงทศนิยมแบบแม่นยำด้วย BigInt หน่วยสตางค์ (ADR-004)
 * ข้ามสตริงที่ไม่ถูกต้องอย่างปลอดภัย และคืน "0.00" เมื่อไม่มีข้อมูล
 */
export function addDecimalStrings(amounts: string[]): string {
  let totalCents = 0n

  for (const raw of amounts) {
    totalCents += decimalToCents(raw)
  }

  const isNegative = totalCents < 0n
  const absStr = (isNegative ? -totalCents : totalCents).toString().padStart(3, '0')
  const formatted = `${absStr.slice(0, -2)}.${absStr.slice(-2)}`
  return isNegative ? `-${formatted}` : formatted
}

/**
 * นับคืนแบบแม่นยำในช่วงครึ่งเปิด [checkIn, checkOut) ∩ [rangeStart, rangeEnd)
 * คืน 0 เมื่อสองช่วงไม่คาบเกี่ยวหรือวันที่ใดไม่ถูกต้อง
 */
export function overlappingNights(
  checkIn: string,
  checkOut: string,
  rangeStart: string,
  rangeEnd: string,
): number {
  if (
    !isValidDate(checkIn) ||
    !isValidDate(checkOut) ||
    !isValidDate(rangeStart) ||
    !isValidDate(rangeEnd)
  ) {
    return 0
  }
  if (checkIn >= checkOut || rangeStart >= rangeEnd) {
    return 0
  }

  const start = checkIn > rangeStart ? checkIn : rangeStart
  const end = checkOut < rangeEnd ? checkOut : rangeEnd
  if (start >= end) {
    return 0
  }

  return nightsBetween(start, end)
}

/**
 * คำนวณตัวชี้วัดงานประจำวัน ความพร้อมของแม่บ้าน รายได้/อัตราการเข้าพักรายเดือน
 * แยกตามประเภทห้อง และพยากรณ์ 7 วัน จากห้อง การจอง และวันที่ปัจจุบันของโรงแรมเท่านั้น
 */
export function summarizeDashboard({ rooms, reservations, today }: SummarizeDashboardInput): DashboardSummary {
  const tomorrow = addDays(today, 1)
  const { monthStart, nextMonthStart, daysInMonth, monthLabel } = monthBounds(today)

  const inventoryRooms = rooms.filter((r) => r.isActive)
  const inactiveRooms = rooms.length - inventoryRooms.length
  const sellableRooms = inventoryRooms.filter((r) => r.operationalStatus === 'ACTIVE')
  const outOfServiceRooms = inventoryRooms.length - sellableRooms.length
  const activeRooms = sellableRooms.length
  const totalRooms = inventoryRooms.length

  const roomById = new Map<number, Room>()
  for (const room of rooms) {
    roomById.set(room.id, room)
  }

  const sellableRoomIds = new Set<number>(sellableRooms.map((r) => r.id))

  let clean = 0
  let cleaning = 0
  let dirty = 0
  for (const room of sellableRooms) {
    if (room.housekeepingStatus === 'CLEAN') clean += 1
    else if (room.housekeepingStatus === 'CLEANING') cleaning += 1
    else if (room.housekeepingStatus === 'DIRTY') dirty += 1
  }

  const housekeeping: DashboardHousekeepingSummary = {
    clean,
    cleaning,
    dirty,
    outOfService: outOfServiceRooms,
  }

  const nonCancelled = reservations.filter((r) => r.status !== 'CANCELLED')

  const occupiedTonightRoomIds = new Set<number>()
  let inHouseCount = 0

  for (const r of nonCancelled) {
    if (r.status === 'CHECKED_IN') {
      inHouseCount += 1
    }
    if (!sellableRoomIds.has(r.room.id)) continue
    if (r.status === 'CHECKED_IN' || overlappingNights(r.checkIn, r.checkOut, today, tomorrow) > 0) {
      occupiedTonightRoomIds.add(r.room.id)
    }
  }

  const occupiedTonight = occupiedTonightRoomIds.size
  const availableTonight = Math.max(0, activeRooms - occupiedTonight)
  const occupancyTonightPct = calcPct(occupiedTonight, activeRooms)

  const arrivalsToday = nonCancelled
    .filter((r) => r.status === 'CONFIRMED' && r.checkIn === today)
    .sort((a, b) => compareRoomNumber(a.room.roomNumber, b.room.roomNumber) || a.id - b.id)

  let arrivalsReadyCount = 0
  for (const r of arrivalsToday) {
    const room = roomById.get(r.room.id)
    if (room && room.isActive && room.operationalStatus === 'ACTIVE' && room.housekeepingStatus === 'CLEAN') {
      arrivalsReadyCount += 1
    }
  }
  const arrivalsBlockedCount = arrivalsToday.length - arrivalsReadyCount

  const departuresToday = nonCancelled
    .filter((r) => r.status === 'CHECKED_IN' && r.checkOut === today)
    .sort((a, b) => compareRoomNumber(a.room.roomNumber, b.room.roomNumber) || a.id - b.id)

  let nightsSold = 0
  let reservationCount = 0
  const monthlyRevenueParts: string[] = []
  const sourceBuckets = new Map<
    ReservationSource,
    { reservationCount: number; nightsSold: number; revenueParts: string[] }
  >()
  for (const source of SOURCE_ORDER) {
    sourceBuckets.set(source, { reservationCount: 0, nightsSold: 0, revenueParts: [] })
  }

  for (const r of nonCancelled) {
    const nightsInMonth = overlappingNights(r.checkIn, r.checkOut, monthStart, nextMonthStart)
    if (nightsInMonth > 0) {
      nightsSold += nightsInMonth
      reservationCount += 1
      const part = multiplyDecimal(r.nightlyRate, nightsInMonth)
      if (part !== null) {
        monthlyRevenueParts.push(part)
      }
      const bucket = sourceBuckets.get(r.source)
      if (bucket) {
        bucket.reservationCount += 1
        bucket.nightsSold += nightsInMonth
        if (part !== null) {
          bucket.revenueParts.push(part)
        }
      }
    }
  }

  const capacityNights = activeRooms * daysInMonth
  const monthlyRevenue = addDecimalStrings(monthlyRevenueParts)
  const monthly: DashboardMonthlySummary = {
    monthLabel,
    daysInMonth,
    nightsSold,
    capacityNights,
    occupancyPct: calcPct(nightsSold, capacityNights),
    revenue: monthlyRevenue,
    reservationCount,
  }

  const totalRevenueCents = decimalToCents(monthlyRevenue)
  const bySource: DashboardSourceSummary[] = SOURCE_ORDER.map((source) => {
    const bucket = sourceBuckets.get(source)!
    const revenue = addDecimalStrings(bucket.revenueParts)
    const sourceCents = decimalToCents(revenue)
    const sharePct =
      totalRevenueCents > 0n
        ? round1((Number(sourceCents) / Number(totalRevenueCents)) * 100)
        : 0
    return {
      source,
      reservationCount: bucket.reservationCount,
      nightsSold: bucket.nightsSold,
      revenue,
      sharePct,
    }
  })

  const byRoomType: DashboardRoomTypeSummary[] = []
  for (const code of ROOM_TYPE_ORDER) {
    const typeRooms = inventoryRooms.filter((r) => r.roomType.code === code)
    if (typeRooms.length === 0) continue

    const typeSellable = typeRooms.filter((r) => r.operationalStatus === 'ACTIVE')
    const typeOccupied = typeSellable.filter((r) => occupiedTonightRoomIds.has(r.id)).length
    const needsCleaning = typeSellable.filter((r) => r.housekeepingStatus !== 'CLEAN').length

    byRoomType.push({
      code,
      name: typeRooms[0].roomType.name,
      basePrice: typeRooms[0].basePrice,
      total: typeRooms.length,
      sellable: typeSellable.length,
      occupiedTonight: typeOccupied,
      availableTonight: Math.max(0, typeSellable.length - typeOccupied),
      needsCleaning,
    })
  }

  const forecast7Days: DashboardForecastDay[] = []
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(today, i)
    const nextDate = addDays(date, 1)
    const dayOccupiedIds = new Set<number>()
    let arrivals = 0
    let departures = 0

    for (const r of nonCancelled) {
      if (r.checkIn === date) arrivals += 1
      if (r.checkOut === date) departures += 1
      if (sellableRoomIds.has(r.room.id) && overlappingNights(r.checkIn, r.checkOut, date, nextDate) > 0) {
        dayOccupiedIds.add(r.room.id)
      }
    }

    const occupied = dayOccupiedIds.size
    forecast7Days.push({
      date,
      occupied,
      sellable: activeRooms,
      pct: calcPct(occupied, activeRooms),
      arrivals,
      departures,
    })
  }

  const roomsNeedingCleaning = sellableRooms
    .filter((r) => r.housekeepingStatus !== 'CLEAN')
    .sort(
      (a, b) =>
        CLEANING_PRIORITY[a.housekeepingStatus] - CLEANING_PRIORITY[b.housekeepingStatus] ||
        compareRoomNumber(a.roomNumber, b.roomNumber),
    )

  return {
    activeRooms,
    totalRooms,
    outOfServiceRooms,
    inactiveRooms,
    housekeeping,
    occupiedTonight,
    availableTonight,
    occupancyTonightPct,
    inHouseCount,
    arrivalsToday,
    arrivalsReadyCount,
    arrivalsBlockedCount,
    departuresToday,
    monthly,
    bySource,
    byRoomType,
    forecast7Days,
    roomsNeedingCleaning,
  }
}
