import type { Reservation, Room, RoomTypeCode } from '../api/types'
import { addDays } from './date'

const TYPE_ORDER: RoomTypeCode[] = ['STANDARD', 'DELUXE', 'SUITE']

export interface RoomGroup {
  code: RoomTypeCode
  name: string
  rooms: Room[]
}

/** Active rooms grouped by room type (Standard, Deluxe, Suite) and sorted by room number. */
export function groupRooms(rooms: Room[]): RoomGroup[] {
  const groups = new Map<RoomTypeCode, RoomGroup>()
  for (const room of rooms) {
    if (!room.isActive) continue
    const group = groups.get(room.roomType.code) ?? { code: room.roomType.code, name: room.roomType.name, rooms: [] }
    group.rooms.push(room)
    groups.set(room.roomType.code, group)
  }
  for (const group of groups.values()) group.rooms.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, 'en', { numeric: true }))
  return [...groups.values()].sort((a, b) => TYPE_ORDER.indexOf(a.code) - TYPE_ORDER.indexOf(b.code))
}

/** One column per night: the dates from `from` for `count` days. */
export function buildDays(from: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(from, i))
}

/** Reservations that occupy inventory, grouped by room id. CANCELLED never occupies a room. */
export function indexByRoom(reservations: Reservation[]): Map<number, Reservation[]> {
  const byRoom = new Map<number, Reservation[]>()
  for (const r of reservations) {
    if (r.status === 'CANCELLED') continue
    const list = byRoom.get(r.room.id) ?? []
    list.push(r)
    byRoom.set(r.room.id, list)
  }
  return byRoom
}

export type Segment =
  | { kind: 'free'; day: string }
  | { kind: 'booked'; reservation: Reservation; span: number; continuesBefore: boolean; continuesAfter: boolean }

/**
 * Turns one room's reservations into table cells for the visible days. A stay covers [checkIn, checkOut),
 * so the checkOut date is free again (same-day turnover) and the next stay may start in that very column.
 */
export function buildSegments(days: string[], reservations: Reservation[]): Segment[] {
  const segments: Segment[] = []
  const first = days[0]
  const endExclusive = addDays(days[days.length - 1], 1)
  let i = 0
  while (i < days.length) {
    const day = days[i]
    const res = reservations.find((r) => r.checkIn <= day && day < r.checkOut)
    if (!res) {
      segments.push({ kind: 'free', day })
      i += 1
      continue
    }
    const lastDay = res.checkOut < endExclusive ? res.checkOut : endExclusive
    let span = 0
    while (i + span < days.length && days[i + span] < lastDay) span += 1
    segments.push({ kind: 'booked', reservation: res, span, continuesBefore: res.checkIn < first, continuesAfter: res.checkOut > endExclusive })
    i += span
  }
  return segments
}
