import { describe, expect, it } from 'vitest'
import type { Reservation, Room } from '../api/types'
import { addDecimalStrings, monthBounds, overlappingNights, summarizeDashboard } from './dashboard'

function makeRoom(overrides: Partial<Room> & Pick<Room, 'id' | 'roomNumber'>): Room {
  return {
    roomType: { code: 'STANDARD', name: 'Standard' },
    basePrice: '1500.00',
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
    ...overrides,
  }
}

function makeReservation(
  overrides: Partial<Reservation> & Pick<Reservation, 'id' | 'checkIn' | 'checkOut'>,
): Reservation {
  return {
    reservationCode: `RES-${String(overrides.id).padStart(4, '0')}`,
    room: { id: 1, roomNumber: '101', roomType: 'Standard' },
    guest: { id: overrides.id, fullName: `Guest ${overrides.id}`, phone: null, email: null },
    guestName: `Guest ${overrides.id}`,
    phone: null,
    email: null,
    nights: 1,
    guestCount: 2,
    nightlyRate: '1500.00',
    totalAmount: '1500.00',
    status: 'CONFIRMED',
    source: 'MANUAL',
    notes: null,
    checkinAt: null,
    checkoutAt: null,
    holdExpiresAt: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  }
}

describe('monthBounds', () => {
  it('computes bounds and Thai label for a regular month', () => {
    const result = monthBounds('2026-06-15')
    expect(result).toEqual({
      monthStart: '2026-06-01',
      nextMonthStart: '2026-07-01',
      daysInMonth: 30,
      monthLabel: 'มิถุนายน 2569',
    })
  })

  it('handles December to January year rollover', () => {
    const result = monthBounds('2026-12-04')
    expect(result).toEqual({
      monthStart: '2026-12-01',
      nextMonthStart: '2027-01-01',
      daysInMonth: 31,
      monthLabel: 'ธันวาคม 2569',
    })
  })

  it('handles leap year February (2028 = 29 days) and non-leap year February (2026 = 28 days)', () => {
    expect(monthBounds('2028-02-10')).toEqual({
      monthStart: '2028-02-01',
      nextMonthStart: '2028-03-01',
      daysInMonth: 29,
      monthLabel: 'กุมภาพันธ์ 2571',
    })
    expect(monthBounds('2026-02-10').daysInMonth).toBe(28)
  })

  it('throws on invalid calendar date', () => {
    expect(() => monthBounds('2026-02-30')).toThrow('Invalid date')
  })
})

describe('addDecimalStrings', () => {
  it('adds decimal strings exactly without floating-point drift', () => {
    expect(addDecimalStrings(['0.1', '0.2'])).toBe('0.30')
    expect(addDecimalStrings(['1800.00', '5400.5', '0.00'])).toBe('7200.50')
    expect(addDecimalStrings(['19.99', '19.99', '19.99'])).toBe('59.97')
  })

  it('handles large amounts with BigInt precision', () => {
    expect(addDecimalStrings(['99999999999999.99', '0.01'])).toBe('100000000000000.00')
  })

  it('returns 0.00 for empty input and safely ignores invalid entries', () => {
    expect(addDecimalStrings([])).toBe('0.00')
    expect(addDecimalStrings(['1200.50', 'not-a-number', '', '10.123', '299.5'])).toBe('1500.00')
  })
})

describe('overlappingNights', () => {
  it('handles same-day turnover cleanly using half-open intervals [checkIn, checkOut)', () => {
    // Guest A checks out on Dec 4; Guest B checks in on Dec 4.
    expect(overlappingNights('2026-12-01', '2026-12-04', '2026-12-04', '2026-12-05')).toBe(0)
    expect(overlappingNights('2026-12-04', '2026-12-06', '2026-12-04', '2026-12-05')).toBe(1)
  })

  it('splits cross-month stays accurately (Dec 30 -> Jan 2 = 2 nights in Dec, 1 in Jan)', () => {
    expect(overlappingNights('2026-12-30', '2027-01-02', '2026-12-01', '2027-01-01')).toBe(2)
    expect(overlappingNights('2026-12-30', '2027-01-02', '2027-01-01', '2027-02-01')).toBe(1)
  })

  it('returns 0 for disjoint or invalid intervals', () => {
    expect(overlappingNights('2026-11-01', '2026-11-05', '2026-12-01', '2027-01-01')).toBe(0)
    expect(overlappingNights('2027-01-05', '2027-01-08', '2026-12-01', '2027-01-01')).toBe(0)
    expect(overlappingNights('2026-12-05', '2026-12-05', '2026-12-01', '2027-01-01')).toBe(0)
    expect(overlappingNights('2026-12-08', '2026-12-05', '2026-12-01', '2027-01-01')).toBe(0)
    expect(overlappingNights('2026-02-30', '2026-03-02', '2026-02-01', '2026-03-01')).toBe(0)
  })
})

describe('summarizeDashboard', () => {
  const today = '2026-12-04'

  const sampleRooms: Room[] = [
    // Deliberately unordered by room type to verify STANDARD -> DELUXE -> SUITE output order
    makeRoom({
      id: 301,
      roomNumber: '301',
      roomType: { code: 'SUITE', name: 'Suite' },
      basePrice: '4500.00',
      housekeepingStatus: 'CLEAN',
    }),
    makeRoom({
      id: 201,
      roomNumber: '201',
      roomType: { code: 'DELUXE', name: 'Deluxe' },
      basePrice: '2500.00',
      housekeepingStatus: 'DIRTY',
    }),
    makeRoom({
      id: 202,
      roomNumber: '202',
      roomType: { code: 'DELUXE', name: 'Deluxe' },
      basePrice: '2500.00',
      operationalStatus: 'OUT_OF_SERVICE',
      housekeepingStatus: 'DIRTY', // OOS room must not count in housekeeping.dirty or roomsNeedingCleaning
    }),
    makeRoom({
      id: 101,
      roomNumber: '101',
      roomType: { code: 'STANDARD', name: 'Standard' },
      basePrice: '1500.00',
      housekeepingStatus: 'CLEAN',
    }),
    makeRoom({
      id: 102,
      roomNumber: '102',
      roomType: { code: 'STANDARD', name: 'Standard' },
      basePrice: '1500.00',
      housekeepingStatus: 'CLEANING',
    }),
    makeRoom({
      id: 103,
      roomNumber: '103',
      roomType: { code: 'STANDARD', name: 'Standard' },
      basePrice: '1500.00',
      housekeepingStatus: 'DIRTY',
    }),
    makeRoom({
      id: 999,
      roomNumber: '999',
      roomType: { code: 'STANDARD', name: 'Standard' },
      basePrice: '1500.00',
      isActive: false, // Inactive room excluded from hotel inventory
      housekeepingStatus: 'DIRTY',
    }),
  ]

  const sampleReservations: Reservation[] = [
    // 1. CHECKED_IN staying through Dec 6 (room 301 - Suite): occupies tonight, in-house, 4 nights in Dec
    makeReservation({
      id: 1,
      room: { id: 301, roomNumber: '301', roomType: 'Suite' },
      checkIn: '2026-12-02',
      checkOut: '2026-12-06',
      nights: 4,
      nightlyRate: '4500.00',
      totalAmount: '18000.00',
      status: 'CHECKED_IN',
    }),
    // 2. Arrival today on CLEAN room 101 (ready): occupies tonight, 2 nights in Dec
    makeReservation({
      id: 2,
      room: { id: 101, roomNumber: '101', roomType: 'Standard' },
      checkIn: '2026-12-04',
      checkOut: '2026-12-06',
      nights: 2,
      nightlyRate: '1500.00',
      totalAmount: '3000.00',
      status: 'CONFIRMED',
    }),
    // 3. Arrival today on DIRTY room 201 (blocked): occupies tonight, 3 nights in Dec
    makeReservation({
      id: 3,
      room: { id: 201, roomNumber: '201', roomType: 'Deluxe' },
      checkIn: '2026-12-04',
      checkOut: '2026-12-07',
      nights: 3,
      nightlyRate: '2500.50',
      totalAmount: '7501.50',
      status: 'CONFIRMED',
    }),
    // 4. Departure today (CHECKED_IN, checkOut === today) on room 102:
    //    Still CHECKED_IN -> counts as in-house & occupied tonight; 2 nights in Dec (Dec 2-4)
    makeReservation({
      id: 4,
      room: { id: 102, roomNumber: '102', roomType: 'Standard' },
      checkIn: '2026-12-02',
      checkOut: '2026-12-04',
      nights: 2,
      nightlyRate: '1500.00',
      totalAmount: '3000.00',
      status: 'CHECKED_IN',
    }),
    // 5. CANCELLED booking covering tonight & Dec — MUST be completely ignored
    makeReservation({
      id: 5,
      room: { id: 103, roomNumber: '103', roomType: 'Standard' },
      checkIn: '2026-12-04',
      checkOut: '2026-12-10',
      nights: 6,
      nightlyRate: '1500.00',
      totalAmount: '9000.00',
      status: 'CANCELLED',
    }),
    // 6. Cross-month stay Dec 30 -> Jan 2 on room 103: only 2 nights belong to Dec
    makeReservation({
      id: 6,
      room: { id: 103, roomNumber: '103', roomType: 'Standard' },
      checkIn: '2026-12-30',
      checkOut: '2027-01-02',
      nights: 3,
      nightlyRate: '1600.25',
      totalAmount: '4800.75',
      status: 'CONFIRMED',
    }),
  ]

  it('computes room inventory, housekeeping, occupancy, arrivals, and departures accurately', () => {
    const summary = summarizeDashboard({
      rooms: sampleRooms,
      reservations: sampleReservations,
      today,
    })

    // Inventory: 6 isActive rooms (5 ACTIVE sellable, 1 OUT_OF_SERVICE), 1 inactive
    expect(summary.totalRooms).toBe(6)
    expect(summary.activeRooms).toBe(5)
    expect(summary.outOfServiceRooms).toBe(1)
    expect(summary.inactiveRooms).toBe(1)

    // Housekeeping counts only active sellable rooms; OOS tracked separately
    expect(summary.housekeeping).toEqual({
      clean: 2, // 101, 301
      cleaning: 1, // 102
      dirty: 2, // 103, 201
      outOfService: 1, // 202
    })

    // Occupied tonight: 301 (CHECKED_IN), 101 (CONFIRMED Dec 4-6), 201 (CONFIRMED Dec 4-7), 102 (CHECKED_IN) = 4
    // Room 103's CANCELLED reservation is ignored -> 1 room available tonight
    expect(summary.occupiedTonight).toBe(4)
    expect(summary.availableTonight).toBe(1)
    expect(summary.occupancyTonightPct).toBe(80)
    expect(summary.inHouseCount).toBe(2)

    // Arrivals today (CONFIRMED with checkIn === today), sorted by roomNumber: 101 (CLEAN), 201 (DIRTY)
    expect(summary.arrivalsToday.map((r) => r.room.roomNumber)).toEqual(['101', '201'])
    expect(summary.arrivalsReadyCount).toBe(1)
    expect(summary.arrivalsBlockedCount).toBe(1)

    // Departures today (CHECKED_IN with checkOut === today)
    expect(summary.departuresToday.map((r) => r.room.roomNumber)).toEqual(['102'])
  })

  it('computes monthly booked revenue (exact BigInt) and occupancy with cross-month proration', () => {
    const summary = summarizeDashboard({
      rooms: sampleRooms,
      reservations: sampleReservations,
      today,
    })

    // Non-cancelled nights in Dec 2026:
    // #1: 4 * 4500.00 = 18000.00
    // #2: 2 * 1500.00 =  3000.00
    // #3: 3 * 2500.50 =  7501.50
    // #4: 2 * 1500.00 =  3000.00
    // #5: CANCELLED   =     0.00
    // #6: 2 * 1600.25 =  3200.50 (Dec 30, Dec 31 only)
    // Total nightsSold = 13, capacity = 5 * 31 = 155, occupancy = round1(13 / 155 * 100) = 8.4
    // Total revenue = 34702.00
    expect(summary.monthly).toEqual({
      monthLabel: 'ธันวาคม 2569',
      daysInMonth: 31,
      nightsSold: 13,
      capacityNights: 155,
      occupancyPct: 8.4,
      revenue: '34702.00',
      reservationCount: 5,
    })
  })

  it('breaks down inventory by room type ordered STANDARD, DELUXE, SUITE', () => {
    const summary = summarizeDashboard({
      rooms: sampleRooms,
      reservations: sampleReservations,
      today,
    })

    expect(summary.byRoomType).toEqual([
      {
        code: 'STANDARD',
        name: 'Standard',
        basePrice: '1500.00',
        total: 3, // 101, 102, 103 (999 inactive excluded)
        sellable: 3,
        occupiedTonight: 2, // 101, 102
        availableTonight: 1, // 103
        needsCleaning: 2, // 102 CLEANING, 103 DIRTY
      },
      {
        code: 'DELUXE',
        name: 'Deluxe',
        basePrice: '2500.00',
        total: 2, // 201, 202 (OOS)
        sellable: 1, // 201
        occupiedTonight: 1, // 201
        availableTonight: 0,
        needsCleaning: 1, // 201 DIRTY (202 OOS excluded)
      },
      {
        code: 'SUITE',
        name: 'Suite',
        basePrice: '4500.00',
        total: 1, // 301
        sellable: 1,
        occupiedTonight: 1, // 301
        availableTonight: 0,
        needsCleaning: 0,
      },
    ])
  })

  it('builds 7-day forecast for today through today + 6 excluding CANCELLED bookings', () => {
    const summary = summarizeDashboard({
      rooms: sampleRooms,
      reservations: sampleReservations,
      today,
    })

    expect(summary.forecast7Days).toEqual([
      // Dec 4: occupied by #1(301), #2(101), #3(201) = 3 (res #4 checks out Dec 4 so [2,4) disjoint from [4,5))
      // arrivals: #2, #3 (2); departures: #4 (1)
      { date: '2026-12-04', occupied: 3, sellable: 5, pct: 60, arrivals: 2, departures: 1 },
      // Dec 5: #1(301), #2(101), #3(201) = 3
      { date: '2026-12-05', occupied: 3, sellable: 5, pct: 60, arrivals: 0, departures: 0 },
      // Dec 6: #3(201) = 1; departures: #1, #2 (2)
      { date: '2026-12-06', occupied: 1, sellable: 5, pct: 20, arrivals: 0, departures: 2 },
      // Dec 7: occupied = 0; departures: #3 (1)
      { date: '2026-12-07', occupied: 0, sellable: 5, pct: 0, arrivals: 0, departures: 1 },
      { date: '2026-12-08', occupied: 0, sellable: 5, pct: 0, arrivals: 0, departures: 0 },
      { date: '2026-12-09', occupied: 0, sellable: 5, pct: 0, arrivals: 0, departures: 0 },
      { date: '2026-12-10', occupied: 0, sellable: 5, pct: 0, arrivals: 0, departures: 0 },
    ])
  })

  it('sorts roomsNeedingCleaning with DIRTY before CLEANING, then by roomNumber', () => {
    const summary = summarizeDashboard({
      rooms: sampleRooms,
      reservations: sampleReservations,
      today,
    })

    expect(summary.roomsNeedingCleaning.map((r) => `${r.roomNumber}:${r.housekeepingStatus}`)).toEqual([
      '103:DIRTY',
      '201:DIRTY',
      '102:CLEANING',
    ])
  })

  it('handles empty rooms and reservations cleanly without NaN or division by zero', () => {
    const summary = summarizeDashboard({
      rooms: [],
      reservations: [],
      today,
    })

    expect(summary.activeRooms).toBe(0)
    expect(summary.totalRooms).toBe(0)
    expect(summary.outOfServiceRooms).toBe(0)
    expect(summary.inactiveRooms).toBe(0)
    expect(summary.housekeeping).toEqual({ clean: 0, cleaning: 0, dirty: 0, outOfService: 0 })
    expect(summary.occupiedTonight).toBe(0)
    expect(summary.availableTonight).toBe(0)
    expect(summary.occupancyTonightPct).toBe(0)
    expect(summary.inHouseCount).toBe(0)
    expect(summary.arrivalsToday).toEqual([])
    expect(summary.arrivalsReadyCount).toBe(0)
    expect(summary.arrivalsBlockedCount).toBe(0)
    expect(summary.departuresToday).toEqual([])
    expect(summary.monthly).toEqual({
      monthLabel: 'ธันวาคม 2569',
      daysInMonth: 31,
      nightsSold: 0,
      capacityNights: 0,
      occupancyPct: 0,
      revenue: '0.00',
      reservationCount: 0,
    })
    expect(summary.byRoomType).toEqual([])
    expect(summary.forecast7Days).toHaveLength(7)
    expect(summary.forecast7Days.every((d) => d.occupied === 0 && d.sellable === 0 && d.pct === 0)).toBe(true)
    expect(summary.roomsNeedingCleaning).toEqual([])
  })
})
