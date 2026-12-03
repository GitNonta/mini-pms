import type { CSSProperties } from 'react'
import type { Reservation, ReservationStatus, Room } from '../../api/types'
import { BanIcon, BrushIcon, CheckIcon, PlusIcon } from '../../components/icons'
import { formatDate, formatTimeAtHotel } from '../../lib/date'
import { OPERATIONAL_LABEL, RESERVATION_LABEL } from '../../lib/labels'
import { buildLane, indexByRoom } from '../../lib/matrix'

/** One pastel per room, cycled; status is always text on the bar, never the colour alone. */
const ROOM_TINTS = [
  'border-room-a-line bg-room-a text-room-a-ink',
  'border-room-b-line bg-room-b text-room-b-ink',
  'border-room-c-line bg-room-c text-room-c-ink',
  'border-room-d-line bg-room-d text-room-d-ink',
]

const HATCH: CSSProperties = {
  backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 5px, rgb(0 0 0 / 0.07) 5px 6px)',
}

const WEEKDAY = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short' })

function dayParts(day: string): { weekday: string; num: number; weekend: boolean } {
  const date = new Date(`${day}T00:00:00Z`)
  const dow = date.getUTCDay()
  return { weekday: WEEKDAY.format(date), num: Number(day.slice(8)), weekend: dow === 0 || dow === 6 }
}

/** "24 ธ.ค." from a stay date. */
function dayMonth(day: string): string {
  const [d, m] = formatDate(day).split(' ')
  return `${d} ${m}`
}

function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join('')
  return letters.toUpperCase()
}

function RoomStatus({ room, inHouse, leavesToday }: { room: Room; inHouse: boolean; leavesToday: boolean }) {
  if (!room.isActive) {
    return (
      <span className="flex items-center gap-1 text-ink-mute">
        <BanIcon size={10} />
        ปิดใช้งาน
      </span>
    )
  }
  if (room.operationalStatus === 'OUT_OF_SERVICE') {
    return (
      <span className="flex items-center gap-1 text-ink-mute">
        <BanIcon size={10} />
        {OPERATIONAL_LABEL.OUT_OF_SERVICE}
      </span>
    )
  }
  if (inHouse) {
    return (
      <span className="flex items-center gap-1 text-ink-soft">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-ink" />
        เข้าพักอยู่{leavesToday ? ' · ออกวันนี้' : ''}
      </span>
    )
  }
  if (room.housekeepingStatus === 'CLEAN') {
    return (
      <span className="flex items-center gap-1 text-ok">
        <CheckIcon size={10} />
        สะอาดพร้อมเข้าพัก
      </span>
    )
  }
  if (room.housekeepingStatus === 'CLEANING') {
    return (
      <span className="flex items-center gap-1 text-info">
        <BrushIcon size={10} />
        กำลังทำความสะอาด
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1 text-warn">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-warn" />
      ยังไม่ทำความสะอาด
    </span>
  )
}

/** Second line of a bar: status as text, the stay dates and, when recorded, the real clock times. */
function stayTimes(r: Reservation): string {
  const times: string[] = []
  if (r.checkinAt) times.push(`เช็คอิน ${formatTimeAtHotel(r.checkinAt)}`)
  if (r.checkoutAt) times.push(`ออก ${formatTimeAtHotel(r.checkoutAt)}`)
  return times.join(' · ')
}

function BookedCell({
  reservation,
  span,
  continuesBefore,
  continuesAfter,
  tint,
  onSelect,
}: {
  reservation: Reservation
  span: number
  continuesBefore: boolean
  continuesAfter: boolean
  tint: string
  onSelect: (r: Reservation) => void
}) {
  if (reservation.status === 'CANCELLED') return null
  const label = RESERVATION_LABEL[reservation.status as Exclude<ReservationStatus, 'CANCELLED'>]
  const times = stayTimes(reservation)
  return (
    <td colSpan={span} className="p-0.5 align-middle">
      <button
        type="button"
        onClick={() => onSelect(reservation)}
        aria-label={`ห้อง ${reservation.room.roomNumber} ${reservation.guestName} ${label} เข้าพัก ${reservation.checkIn} ออก ${reservation.checkOut} เปิดรายละเอียด`}
        title={`${reservation.guestName} · ${reservation.checkIn} → ${reservation.checkOut} · ${label}${times ? ` · ${times}` : ''}`}
        className={`flex h-9 w-full items-center gap-1.5 overflow-hidden rounded-lg border px-1.5 text-left transition-shadow duration-150 hover:shadow-lift ${tint} ${
          continuesBefore ? 'rounded-l-none border-l-0 pl-1' : ''
        } ${continuesAfter ? 'rounded-r-none border-r-0 pr-1' : ''}`}
      >
        <span
          aria-hidden="true"
          className="grid size-6 shrink-0 place-items-center rounded-full bg-white/80 text-[9px] font-bold leading-none"
        >
          {initials(reservation.guestName)}
        </span>
        {span >= 2 && (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[11.5px] font-bold leading-tight">
              {continuesBefore ? '◂ ' : ''}
              {reservation.guestName}
              {continuesAfter ? ' ▸' : ''}
            </span>
            <span className="flex items-center gap-1 text-[10px] font-normal leading-tight">
              <span className="shrink-0">{label}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">
                {dayMonth(reservation.checkIn)} – {dayMonth(reservation.checkOut)}
                {times ? ` · ${times}` : ''}
              </span>
            </span>
          </span>
        )}
      </button>
    </td>
  )
}

export default function RoomMatrix({
  rooms,
  reservations,
  days,
  today,
  onSelect,
  onAdd,
}: {
  rooms: Room[]
  reservations: Reservation[]
  days: string[]
  today: string
  onSelect: (r: Reservation) => void
  onAdd: (room: Room, day: string) => void
}) {
  const byRoom = indexByRoom(reservations)
  const colCount = days.length

  return (
    <table className="w-full table-fixed border-collapse text-sm">
      <caption className="sr-only">
        ปฏิทินการจองห้องพักรายคืน หนึ่งคอลัมน์ต่อหนึ่งวัน ช่วงวันที่เข้าพักนับจากวันเช็คอินถึงก่อนวันเช็คเอาท์
      </caption>
      <colgroup>
        {days.map((day) => (
          <col key={day} className={`border-l border-line/70 ${day === today ? 'bg-brand-soft/40' : ''}`} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {days.map((day) => {
            const { weekday, num, weekend } = dayParts(day)
            const isToday = day === today
            return (
              <th
                key={day}
                scope="col"
                aria-current={isToday ? 'date' : undefined}
                className="px-0 pb-1.5 pt-2 text-center align-bottom font-normal"
              >
                <time dateTime={day} className="flex justify-center">
                  <span
                    className={`flex w-full min-w-0 flex-col items-center rounded-lg px-0 py-0.5 ${
                      isToday ? 'mx-px border-[1.5px] border-brand bg-surface' : ''
                    }`}
                  >
                    <span className={`text-[12px] font-semibold leading-tight tabular-nums ${weekend && !isToday ? 'text-ink-mute' : 'text-ink'}`}>
                      {String(num).padStart(2, '0')}
                    </span>
                    <span className={`text-[10px] leading-tight ${isToday ? 'text-brand-dark' : 'text-ink-mute'}`}>{weekday}</span>
                    {isToday && <span className="text-[8px] font-bold leading-tight tracking-wide text-brand-dark">วันนี้</span>}
                  </span>
                </time>
              </th>
            )
          })}
        </tr>
      </thead>
      {rooms.map((room, index) => {
        const stays = byRoom.get(room.id) ?? []
        const current = stays.find((r) => r.status === 'CHECKED_IN' && r.checkIn <= today && today < r.checkOut)
        const closed = !room.isActive || room.operationalStatus === 'OUT_OF_SERVICE'
        const closedLabel = room.isActive ? OPERATIONAL_LABEL.OUT_OF_SERVICE : 'ปิดใช้งาน'
        const tint = ROOM_TINTS[index % ROOM_TINTS.length]
        return (
          <tbody key={room.id}>
            <tr>
              <th scope="row" colSpan={colCount} className="border-y border-line bg-canvas/70 px-2 py-0.5 text-center font-normal">
                <span className="inline-flex items-center gap-2 text-[11px] leading-5 text-ink-soft">
                  <span className="font-semibold text-ink">ห้อง {room.roomNumber}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[10.5px]">{room.roomType.name}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[10.5px]">
                    <RoomStatus room={room} inHouse={Boolean(current)} leavesToday={current?.checkOut === today} />
                  </span>
                </span>
              </th>
            </tr>
            <tr>
              {buildLane(days, stays).map((seg, i) => {
                if (seg.kind === 'booked') return <BookedCell key={`${room.id}-${seg.reservation.id}-${i}`} {...seg} tint={tint} onSelect={onSelect} />
                if (closed) {
                  return (
                    <td key={`${room.id}-closed-${seg.day}`} colSpan={seg.span} className="p-0.5 align-middle">
                      <div
                        style={HATCH}
                        className="flex h-9 items-center justify-center gap-1 rounded-lg border border-dashed border-line-strong bg-canvas/60 text-[11px] font-medium text-ink-soft"
                      >
                        <BanIcon size={11} />
                        {closedLabel}
                      </div>
                    </td>
                  )
                }
                return (
                  <td key={`${room.id}-free-${seg.day}`} colSpan={seg.span} className="p-0.5 align-middle">
                    <button
                      type="button"
                      onClick={() => onAdd(room, seg.day)}
                      aria-label={`เพิ่มการจอง ห้อง ${room.roomNumber} เริ่ม ${formatDate(seg.day)}`}
                      title={`เพิ่มการจอง ห้อง ${room.roomNumber} เริ่ม ${formatDate(seg.day)}`}
                      className="flex h-9 w-full items-center justify-center rounded-lg border border-dashed border-brand/60 bg-brand-soft/60 text-brand-dark transition-colors hover:bg-brand-soft"
                    >
                      <PlusIcon size={14} />
                    </button>
                  </td>
                )
              })}
            </tr>
          </tbody>
        )
      })}
    </table>
  )
}
