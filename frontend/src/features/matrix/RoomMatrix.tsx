import type { Reservation, ReservationStatus, Room } from '../../api/types'
import { BanIcon, BrushIcon, CheckIcon } from '../../components/icons'
import { formatDate } from '../../lib/date'
import { OPERATIONAL_LABEL, RESERVATION_LABEL } from '../../lib/labels'
import { buildSegments, groupRooms, indexByRoom } from '../../lib/matrix'

const BOOKED_STYLE: Record<Exclude<ReservationStatus, 'CANCELLED'>, string> = {
  CONFIRMED: 'border-blue-400 bg-blue-50 text-blue-950 hover:bg-blue-100/80',
  CHECKED_IN: 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100/80',
  CHECKED_OUT: 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200/70',
}

function shortDay(day: string): { weekday: string; date: string } {
  const label = formatDate(day) // e.g. "27 ธ.ค. 2569"
  const [d, m] = label.split(' ')
  const weekday = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short' }).format(new Date(`${day}T00:00:00Z`))
  return { weekday, date: `${d} ${m}` }
}

function RoomStatus({ room, inHouse, leavesToday }: { room: Room; inHouse: boolean; leavesToday: boolean }) {
  if (room.operationalStatus === 'OUT_OF_SERVICE') {
    return (
      <span className="flex items-center gap-1 text-ink-mute">
        <BanIcon size={12} />
        {OPERATIONAL_LABEL.OUT_OF_SERVICE}
      </span>
    )
  }
  if (inHouse) {
    return (
      <span className="flex items-center gap-1 text-slate-700">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-slate-500" />
        เข้าพักอยู่{leavesToday ? ' · ออกวันนี้' : ''}
      </span>
    )
  }
  if (room.housekeepingStatus === 'CLEAN') {
    return (
      <span className="flex items-center gap-1 text-emerald-700">
        <CheckIcon size={12} />
        สะอาดพร้อมเข้าพัก
      </span>
    )
  }
  if (room.housekeepingStatus === 'CLEANING') {
    return (
      <span className="flex items-center gap-1 text-sky-700">
        <BrushIcon size={12} />
        กำลังทำความสะอาด
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1 text-amber-700">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-500" />
      ยังไม่ทำความสะอาด
    </span>
  )
}

function BookedCell({
  reservation,
  span,
  continuesBefore,
  continuesAfter,
  onSelect,
}: {
  reservation: Reservation
  span: number
  continuesBefore: boolean
  continuesAfter: boolean
  onSelect: (r: Reservation) => void
}) {
  if (reservation.status === 'CANCELLED') return null
  const label = RESERVATION_LABEL[reservation.status]
  return (
    <td colSpan={span} className="border-b border-line p-1 align-middle">
      <button
        type="button"
        onClick={() => onSelect(reservation)}
        aria-label={`ห้อง ${reservation.room.roomNumber} ${reservation.guestName} ${label} เข้าพัก ${reservation.checkIn} ออก ${reservation.checkOut} เปิดรายละเอียด`}
        title={`${reservation.guestName} · ${reservation.checkIn} → ${reservation.checkOut} · ${label}`}
        className={`flex h-7 w-full items-center gap-1.5 overflow-hidden rounded-md border-l-[3px] px-1.5 text-left transition-colors ${BOOKED_STYLE[reservation.status]} ${
          continuesBefore ? 'rounded-l-none' : ''
        } ${continuesAfter ? 'rounded-r-none' : ''}`}
      >
        <span
          aria-hidden="true"
          className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-white/80 text-[9px] font-semibold uppercase"
        >
          {reservation.guestName.trim().charAt(0)}
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
          {continuesBefore ? '◂ ' : ''}
          {reservation.guestName}
          {continuesAfter ? ' ▸' : ''}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1 text-[10px] opacity-70">
          <span>{label}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">{reservation.nights} คืน</span>
        </span>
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
}: {
  rooms: Room[]
  reservations: Reservation[]
  days: string[]
  today: string
  onSelect: (r: Reservation) => void
}) {
  const groups = groupRooms(rooms)
  const byRoom = indexByRoom(reservations)
  const colCount = days.length + 1
  const freePerDay = days.map((day) => rooms.filter((room) => !(byRoom.get(room.id) ?? []).some((r) => r.checkIn <= day && day < r.checkOut)).length)

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="ตารางห้องพักและการจอง เลื่อนดูตามแนวนอนได้"
      className="relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-accent"
    >
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          ตารางการจองห้องพักรายคืน ช่วงวันที่เข้าพักนับจากวันเช็คอินถึงก่อนวันเช็คเอาท์
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 w-33 min-w-33 border-b border-r border-line bg-surface px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-ink-mute"
            >
              ห้อง
            </th>
            {days.map((day, index) => {
              const { weekday, date } = shortDay(day)
              const isToday = day === today
              return (
                <th
                  key={day}
                  scope="col"
                  className={`min-w-24 border-b border-line px-2 py-1.5 text-left align-bottom ${isToday ? 'bg-canvas' : ''}`}
                >
                  <time dateTime={day} className="block">
                    <span className={`block text-[11px] font-medium ${isToday ? 'text-ink' : 'text-ink-mute'}`}>
                      {isToday ? 'วันนี้ · ' : ''}
                      {weekday}
                    </span>
                    <span className="mt-0.5 block text-[13px] font-semibold leading-tight">{date}</span>
                    <span className="mt-0.5 block text-[10px] font-normal text-ink-mute">{freePerDay[index]} ว่าง</span>
                  </time>
                </th>
              )
            })}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.code}>
            <tr>
              <th
                scope="colgroup"
                colSpan={colCount}
                className="border-b border-line bg-surface px-3 pb-1.5 pt-3.5 text-left text-xs font-semibold"
              >
                {group.name} ({group.rooms.length} ห้อง)
              </th>
            </tr>
            {group.rooms.map((room) => {
              const stays = byRoom.get(room.id) ?? []
              const current = stays.find((r) => r.status === 'CHECKED_IN' && r.checkIn <= today && today < r.checkOut)
              return (
                <tr key={room.id} className="group/row">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-b border-r border-line bg-surface px-3 py-1.5 text-left align-middle font-normal"
                  >
                    <span className="block text-[13px] font-semibold leading-tight">{room.roomNumber}</span>
                    <span className="mt-0.5 block text-[11px]">
                      <RoomStatus room={room} inHouse={Boolean(current)} leavesToday={current?.checkOut === today} />
                    </span>
                  </th>
                  {buildSegments(days, stays).map((seg, index) =>
                    seg.kind === 'free' ? (
                      <td
                        key={`${room.id}-free-${seg.day}`}
                        className={`border-b border-line p-1 align-middle ${seg.day === today ? 'bg-canvas/60' : ''}`}
                      >
                        <span className="sr-only">ว่าง</span>
                      </td>
                    ) : (
                      <BookedCell key={`${room.id}-${seg.reservation.id}-${index}`} {...seg} onSelect={onSelect} />
                    ),
                  )}
                </tr>
              )
            })}
          </tbody>
        ))}
      </table>
    </div>
  )
}
