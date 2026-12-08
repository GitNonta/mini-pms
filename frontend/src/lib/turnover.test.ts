import { describe, expect, it } from 'vitest'
import type { HousekeepingRoom, Reservation } from '../api/types'
import { formatClock, minutesAtHotel, parseClock, planTurnover } from './turnover'

const room = (id: number, over: Partial<HousekeepingRoom> = {}): HousekeepingRoom => ({
  id,
  roomNumber: String(100 + id),
  roomType: { code: 'STANDARD', name: 'Standard' },
  operationalStatus: 'ACTIVE',
  housekeepingStatus: 'DIRTY',
  statusChangedAt: null,
  ...over,
})
const res = (id: number, roomId: number, status: Reservation['status']): Reservation =>
  ({ id, room: { id: roomId, roomNumber: String(100 + roomId), roomType: 'STANDARD' }, guestName: `G${id}`, status }) as Reservation

/** เวลาโรงแรม (UTC+7) ของวันที่ 4 ธ.ค. 2026 */
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 4, h - 7, m))
const NOON = 12 * 60

const base = { staff: 2, minutesPerRoom: 30 }

describe('planTurnover', () => {
  it('10 rooms leaving at 12:00, 2 maids at 30 min: last 2 rooms finish 14:30 and are late', () => {
    const rooms = Array.from({ length: 10 }, (_, i) => room(i + 1))
    const plan = planTurnover({
      ...base,
      rooms,
      arrivals: rooms.map((r) => res(100 + r.id, r.id, 'CONFIRMED')),
      departures: rooms.map((r) => res(r.id, r.id, 'CHECKED_IN')),
      nowAt: at(12),
    })
    expect(plan.toClean).toBe(10)
    expect(plan.finishAt).toBe(NOON + 150)
    expect(plan.late).toBe(2)
    expect(plan.staffNeeded).toBe(3)
  })

  it('is on time when there are enough maids', () => {
    const rooms = Array.from({ length: 4 }, (_, i) => room(i + 1))
    const plan = planTurnover({
      ...base,
      rooms,
      arrivals: rooms.map((r) => res(100 + r.id, r.id, 'CONFIRMED')),
      departures: rooms.map((r) => res(r.id, r.id, 'CHECKED_IN')),
      nowAt: at(12),
    })
    expect(plan.late).toBe(0)
    expect(plan.staffNeeded).toBe(1)
  })

  it('reports staffNeeded null when even one maid per room cannot make it', () => {
    const plan = planTurnover({
      ...base,
      rooms: [room(1)],
      arrivals: [res(11, 1, 'CONFIRMED')],
      departures: [],
      nowAt: at(13, 50),
    })
    expect(plan.late).toBe(1)
    expect(plan.staffNeeded).toBeNull()
  })

  it('lists rooms already clean as READY and ignores out-of-service rooms and cancelled arrivals', () => {
    const rooms = [room(1, { housekeepingStatus: 'CLEAN' }), room(2, { operationalStatus: 'OUT_OF_SERVICE' }), room(3)]
    const plan = planTurnover({
      ...base,
      rooms,
      arrivals: [res(11, 1, 'CONFIRMED'), res(12, 2, 'CONFIRMED'), res(13, 3, 'CANCELLED')],
      departures: [],
      nowAt: at(12),
    })
    expect(plan.rows.map((r) => [r.room.id, r.state])).toEqual([[1, 'READY']])
    expect(plan.toClean).toBe(0)
    expect(plan.staffNeeded).toBeNull()
  })

  it('does not start a room before 12:00 while the old guest is still in house', () => {
    const plan = planTurnover({
      ...base,
      rooms: [room(1)],
      arrivals: [res(11, 1, 'CONFIRMED')],
      departures: [res(1, 1, 'CHECKED_IN')],
      nowAt: at(9),
    })
    expect(plan.rows[0].readyAt).toBe(NOON + 30)
  })

  it('starts a room already vacated (DIRTY, old guest checked out) right now', () => {
    const plan = planTurnover({
      ...base,
      rooms: [room(1)],
      arrivals: [res(11, 1, 'CONFIRMED')],
      departures: [res(1, 1, 'CHECKED_OUT')],
      nowAt: at(9),
    })
    expect(plan.rows[0].readyAt).toBe(9 * 60 + 30)
  })

  it('counts only the remaining time of a room being cleaned and keeps that maid busy until then', () => {
    const rooms = [room(1, { housekeepingStatus: 'CLEANING', statusChangedAt: at(12, 20).toISOString() }), room(2), room(3)]
    const plan = planTurnover({
      staff: 1,
      minutesPerRoom: 30,
      rooms,
      arrivals: rooms.map((r) => res(100 + r.id, r.id, 'CONFIRMED')),
      departures: [],
      nowAt: at(12, 25),
    })
    const byRoom = new Map(plan.rows.map((r) => [r.room.id, r]))
    expect(byRoom.get(1)).toMatchObject({ inProgress: true, readyAt: NOON + 50 }) // started 12:20, 30 min → 12:50
    expect(byRoom.get(2)?.readyAt).toBe(NOON + 80) // the only maid is free after room 1
    expect(byRoom.get(3)?.readyAt).toBe(NOON + 110)
  })

  it('honours custom check-out / check-in times', () => {
    const rooms = [room(1)]
    const input = { ...base, rooms, arrivals: [res(11, 1, 'CONFIRMED')], departures: [res(1, 1, 'CHECKED_IN')], nowAt: at(9) }
    expect(planTurnover({ ...input, checkoutMinutes: 11 * 60, checkinMinutes: 12 * 60 }).rows[0]).toMatchObject({ readyAt: 11 * 60 + 30, state: 'ON_TIME' })
    expect(planTurnover({ ...input, checkoutMinutes: 11 * 60, checkinMinutes: 11 * 60 + 15 }).rows[0].state).toBe('LATE')
  })
})

describe('clock helpers', () => {
  it('reads hotel time (UTC+7) regardless of the machine zone', () => {
    expect(minutesAtHotel(new Date('2026-12-04T05:30:00Z'))).toBe(12 * 60 + 30)
    expect(minutesAtHotel(new Date('2026-12-04T17:05:00Z'))).toBe(5)
  })
  it('formats minutes, flagging the next day', () => {
    expect(formatClock(14 * 60)).toBe('14:00')
    expect(formatClock(24 * 60 + 10)).toBe('00:10 (+1 วัน)')
  })
  it('parses HH:MM and rejects bad input', () => {
    expect(parseClock('14:00')).toBe(840)
    expect(parseClock('9:05')).toBe(545)
    expect(parseClock('24:00')).toBeNull()
    expect(parseClock('')).toBeNull()
  })
})
