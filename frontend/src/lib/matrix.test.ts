import type { Reservation, Room } from '../api/types'
import { buildDays, buildSegments, groupRooms, indexByRoom } from './matrix'

function room(id: number, roomNumber: string, code: Room['roomType']['code'], extra: Partial<Room> = {}): Room {
  return {
    id,
    roomNumber,
    roomTypeId: id,
    roomType: { code, name: code[0] + code.slice(1).toLowerCase() },
    basePrice: '1200.00',
    maxGuests: 2,
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
    ...extra,
  }
}

function res(id: number, roomId: number, checkIn: string, checkOut: string, status: Reservation['status'] = 'CONFIRMED'): Reservation {
  return {
    id,
    reservationCode: `RSV-${id}`,
    room: { id: roomId, roomNumber: String(roomId), roomType: 'STANDARD' },
    guest: { id, fullName: 'x', phone: null, email: null },
    guestName: `guest ${id}`,
    phone: null,
    email: null,
    checkIn,
    checkOut,
    nights: 1,
    guestCount: 1,
    nightlyRate: '1200.00',
    totalAmount: '1200.00',
    status,
    source: 'MANUAL',
    notes: null,
    checkinAt: null,
    checkoutAt: null,
    holdExpiresAt: null,
    createdAt: '',
    updatedAt: '',
  }
}

describe('groupRooms', () => {
  it('orders types Standard, Deluxe, Suite, sorts numerically and drops inactive rooms', () => {
    const groups = groupRooms([
      room(3, '301', 'SUITE'),
      room(2, '201', 'DELUXE'),
      room(11, '110', 'STANDARD'),
      room(9, '101', 'STANDARD'),
      room(10, '109', 'STANDARD', { isActive: false }),
    ])
    expect(groups.map((g) => g.code)).toEqual(['STANDARD', 'DELUXE', 'SUITE'])
    expect(groups[0].rooms.map((r) => r.roomNumber)).toEqual(['101', '110'])
  })
})

describe('indexByRoom', () => {
  it('ignores cancelled reservations', () => {
    const map = indexByRoom([res(1, 5, '2026-12-24', '2026-12-27', 'CANCELLED'), res(2, 5, '2026-12-27', '2026-12-30')])
    expect(map.get(5)?.map((r) => r.id)).toEqual([2])
  })
})

describe('buildSegments', () => {
  const days = buildDays('2026-12-24', 7) // 24..30

  it('covers [checkIn, checkOut): checkOut day is free again and the next stay can start there', () => {
    const segs = buildSegments(days, [res(1, 5, '2026-12-24', '2026-12-27'), res(2, 5, '2026-12-27', '2026-12-29')])
    expect(segs.map((s) => (s.kind === 'booked' ? `R${s.reservation.id}x${s.span}` : s.day.slice(8)))).toEqual(['R1x3', 'R2x2', '29', '30'])
  })

  it('marks stays that start before or end after the visible window', () => {
    const segs = buildSegments(days, [res(1, 5, '2026-12-20', '2026-12-26'), res(2, 5, '2026-12-29', '2027-01-03')])
    const booked = segs.filter((s) => s.kind === 'booked')
    expect(booked[0]).toMatchObject({ span: 2, continuesBefore: true, continuesAfter: false })
    expect(booked[1]).toMatchObject({ span: 2, continuesBefore: false, continuesAfter: true })
  })

  it('returns only free cells for a room without reservations', () => {
    const segs = buildSegments(days, [])
    expect(segs).toHaveLength(7)
    expect(segs.every((s) => s.kind === 'free')).toBe(true)
  })
})
