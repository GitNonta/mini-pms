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

/** First day of the month that contains `date` (YYYY-MM-DD -> YYYY-MM-01). */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`
}

/** `monthStart` moved by whole months (negative = earlier). */
export function addMonths(month: string, delta: number): string {
  const total = Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + delta
  const year = Math.floor(total / 12)
  return `${String(year).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}-01`
}

/** Number of calendar days in the month that starts at `month`. */
export function daysInMonth(month: string): number {
  return Math.round((Date.parse(`${addMonths(month, 1)}T00:00:00Z`) - Date.parse(`${month}T00:00:00Z`)) / 86_400_000)
}

/** Every day of one calendar month, one column per night. */
export function buildMonthDays(month: string): string[] {
  const first = monthStart(month)
  return buildDays(first, daysInMonth(first))
}

export type LaneSegment =
  | { kind: 'free'; day: string; span: number }
  | { kind: 'booked'; reservation: Reservation; span: number; continuesBefore: boolean; continuesAfter: boolean }

/** Like `buildSegments`, but a run of free nights becomes one wide free cell that starts on its first night. */
export function buildLane(days: string[], reservations: Reservation[]): LaneSegment[] {
  const lane: LaneSegment[] = []
  for (const seg of buildSegments(days, reservations)) {
    const last = lane[lane.length - 1]
    if (seg.kind === 'free') {
      if (last?.kind === 'free') last.span += 1
      else lane.push({ kind: 'free', day: seg.day, span: 1 })
    } else lane.push(seg)
  }
  return lane
}

export interface RoomRange {
  key: string
  label: string
  min: string
  max: string
}

/** Room-number range filter: rooms grouped by hundreds digit, e.g. 101-118, 201-210. */
export function roomRanges(rooms: Room[]): RoomRange[] {
  const byHundred = new Map<number, string[]>()
  for (const room of rooms) {
    const n = Number.parseInt(room.roomNumber, 10)
    if (Number.isNaN(n)) continue
    const key = Math.floor(n / 100)
    byHundred.set(key, [...(byHundred.get(key) ?? []), room.roomNumber])
  }
  return [...byHundred.entries()]
    .sort(([a], [b]) => a - b)
    .map(([key, numbers]) => {
      const sorted = [...numbers].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      return { key: String(key), label: `ห้อง ${sorted[0]}–${sorted[sorted.length - 1]}`, min: sorted[0], max: sorted[sorted.length - 1] }
    })
}

/** Rooms in number order, inactive ones included (they are drawn hatched, never hidden). */
export function sortRooms(rooms: Room[]): Room[] {
  return [...rooms].sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, 'en', { numeric: true }))
}
