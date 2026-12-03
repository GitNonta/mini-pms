import type { HousekeepingStatus, Reservation, ReservationStatus, Room } from '../../api/types'
import { formatDate } from '../../lib/date'
import { HOUSEKEEPING_LABEL, OPERATIONAL_LABEL, RESERVATION_LABEL } from '../../lib/labels'
import { buildSegments, groupRooms, indexByRoom } from '../../lib/matrix'

const HOUSEKEEPING_STYLE: Record<HousekeepingStatus, string> = {
  DIRTY: 'border-amber-500 bg-amber-100 text-amber-900',
  CLEANING: 'border-sky-500 bg-sky-100 text-sky-900',
  CLEAN: 'border-emerald-600 bg-emerald-100 text-emerald-900',
}

const HOUSEKEEPING_MARK: Record<HousekeepingStatus, string> = { DIRTY: '●', CLEANING: '◐', CLEAN: '✓' }

const BOOKED_STYLE: Record<Exclude<ReservationStatus, 'CANCELLED'>, string> = {
  CONFIRMED: 'border-indigo-700 bg-indigo-50 text-indigo-950',
  CHECKED_IN: 'border-teal-700 bg-teal-100 text-teal-950',
  CHECKED_OUT: 'border-slate-500 bg-slate-200 text-slate-800',
}

function shortDay(day: string): { weekday: string; date: string } {
  const label = formatDate(day) // e.g. "27 ธ.ค. 2569"
  const [d, m] = label.split(' ')
  const weekday = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short' }).format(new Date(`${day}T00:00:00Z`))
  return { weekday, date: `${d} ${m}` }
}

function RoomHeader({ room }: { room: Room }) {
  const outOfService = room.operationalStatus === 'OUT_OF_SERVICE'
  return (
    <th scope="row" className="sticky left-0 z-10 min-w-40 border-b border-r border-slate-200 bg-white px-3 py-2 text-left align-top">
      <span className="font-semibold">{room.roomNumber}</span>
      <span className="mt-1 flex flex-wrap gap-1 text-xs font-medium">
        <span className={`rounded border px-1.5 py-0.5 ${HOUSEKEEPING_STYLE[room.housekeepingStatus]}`}>
          <span aria-hidden="true">{HOUSEKEEPING_MARK[room.housekeepingStatus]} </span>
          {HOUSEKEEPING_LABEL[room.housekeepingStatus]}
        </span>
        {outOfService && <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-white">{OPERATIONAL_LABEL.OUT_OF_SERVICE}</span>}
      </span>
    </th>
  )
}

function BookedCell({ reservation, span, continuesBefore, continuesAfter, onSelect }: { reservation: Reservation; span: number; continuesBefore: boolean; continuesAfter: boolean; onSelect: (r: Reservation) => void }) {
  if (reservation.status === 'CANCELLED') return null
  const label = RESERVATION_LABEL[reservation.status]
  return (
    <td colSpan={span} className="border-b border-slate-200 p-0.5 align-top">
      <button
        type="button"
        onClick={() => onSelect(reservation)}
        aria-label={`ห้อง ${reservation.room.roomNumber} ${reservation.guestName} ${label} เข้าพัก ${reservation.checkIn} ออก ${reservation.checkOut} เปิดรายละเอียด`}
        title={`${reservation.guestName} · ${reservation.checkIn} → ${reservation.checkOut} · ${label}`}
        className={`block h-full min-h-11 w-full overflow-hidden border-l-4 px-2 py-1 text-left text-xs hover:brightness-95 focus-visible:outline-2 focus-visible:outline-slate-900 ${BOOKED_STYLE[reservation.status]} ${continuesBefore ? 'rounded-l-none' : 'rounded-l'} ${continuesAfter ? 'rounded-r-none' : 'rounded-r'}`}
      >
        <span className="block truncate font-medium">{continuesBefore ? '◂ ' : ''}{reservation.guestName}{continuesAfter ? ' ▸' : ''}</span>
        <span className="block truncate">{label}</span>
      </button>
    </td>
  )
}

export default function RoomMatrix({ rooms, reservations, days, onSelect }: { rooms: Room[]; reservations: Reservation[]; days: string[]; onSelect: (r: Reservation) => void }) {
  const groups = groupRooms(rooms)
  const byRoom = indexByRoom(reservations)
  const colCount = days.length + 1

  return (
    <div tabIndex={0} role="region" aria-label="ตารางห้องพักและการจอง เลื่อนดูตามแนวนอนได้" className="overflow-x-auto rounded border border-slate-200 bg-white focus-visible:outline-2 focus-visible:outline-slate-900">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">ตารางการจองห้องพักรายคืน ช่วงวันที่เข้าพักนับจากวันเช็คอินถึงก่อนวันเช็คเอาท์</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-100 px-3 py-2 text-left">ห้อง</th>
            {days.map((day) => {
              const { weekday, date } = shortDay(day)
              return (
                <th key={day} scope="col" className="min-w-16 border-b border-slate-200 bg-slate-100 px-1 py-2 text-center text-xs font-medium">
                  <time dateTime={day}>
                    <span className="block text-slate-600">{weekday}</span>
                    {date}
                  </time>
                </th>
              )
            })}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.code}>
            <tr>
              <th scope="colgroup" colSpan={colCount} className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-700">
                {group.name} ({group.rooms.length} ห้อง)
              </th>
            </tr>
            {group.rooms.map((room) => (
              <tr key={room.id} className={room.operationalStatus === 'OUT_OF_SERVICE' ? 'bg-slate-100' : undefined}>
                <RoomHeader room={room} />
                {buildSegments(days, byRoom.get(room.id) ?? []).map((seg) =>
                  seg.kind === 'free' ? (
                    <td key={seg.day} className="border-b border-slate-200 p-0.5 text-center text-xs text-slate-500">
                      <span className="sr-only">ว่าง</span>
                      <span aria-hidden="true">·</span>
                    </td>
                  ) : (
                    <BookedCell key={`${seg.reservation.id}-${seg.span}`} {...seg} onSelect={onSelect} />
                  ),
                )}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}
