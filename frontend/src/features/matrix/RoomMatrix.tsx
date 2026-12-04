import { useEffect, useState } from 'react'
import type { Reservation, ReservationStatus, Room } from '../../api/types'
import { BanIcon, BrushIcon, CheckIcon } from '../../components/icons'
import { formatDate } from '../../lib/date'
import { OPERATIONAL_LABEL, RESERVATION_LABEL } from '../../lib/labels'
import { buildSegments, groupRooms, indexByRoom } from '../../lib/matrix'

const BOOKED_STYLE: Record<Exclude<ReservationStatus, 'CANCELLED'>, string> = {
  // ยังไม่ยืนยัน: เส้นประ + สีเตือน เพื่อให้ต่างจากห้องที่จองจริงแล้ว
  PENDING: 'border-dashed border-warn/45 bg-warn-soft text-warn hover:shadow-lift',
  CONFIRMED: 'border-book-line bg-book text-book-ink hover:shadow-lift',
  CHECKED_IN: 'border-stay-line bg-stay text-stay-ink hover:shadow-lift',
  CHECKED_OUT: 'border-past-line bg-past text-past-ink hover:shadow-lift',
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
        <BanIcon size={11} />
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
        <CheckIcon size={11} />
        สะอาดพร้อมเข้าพัก
      </span>
    )
  }
  if (room.housekeepingStatus === 'CLEANING') {
    return (
      <span className="flex items-center gap-1 text-info">
        <BrushIcon size={11} />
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

/** "เหลือ 12 น." สำหรับห้องที่ถือไว้ชั่วคราว; พาเรนต์เดินนาฬิกาให้ทุก 15 วินาที (ADR-020) */
function holdLeft(holdExpiresAt: string | null, now: number): string {
  if (!holdExpiresAt) return 'รอยืนยัน'
  const minutes = Math.ceil((Date.parse(holdExpiresAt) - now) / 60_000)
  return minutes > 0 ? `เหลือ ${minutes} น.` : 'หมดเวลาแล้ว'
}

/** เดินนาฬิกาเองเฉพาะแถบที่รอยืนยัน (มีไม่กี่รายการและอายุสั้น) เพื่อให้เวลาที่เหลือลดลงเอง */
function HoldLeft({ holdExpiresAt }: { holdExpiresAt: string | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  return <>{holdLeft(holdExpiresAt, now)}</>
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
        className={`flex min-h-10 w-full items-center gap-2 overflow-hidden rounded-lg border px-2 py-1 text-left transition-[background-color,box-shadow] duration-150 ${BOOKED_STYLE[reservation.status]} ${
          continuesBefore ? 'rounded-l-none border-l-0 pl-1.5' : ''
        } ${continuesAfter ? 'rounded-r-none border-r-0 pr-1.5' : ''}`}
      >
        <span
          aria-hidden="true"
          className="grid size-6 shrink-0 place-items-center rounded-full bg-white/75 text-[9px] font-semibold uppercase"
        >
          {reservation.guestName.trim().charAt(0)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11.5px] font-semibold leading-tight">
            {continuesBefore ? '◂ ' : ''}
            {reservation.guestName}
            {continuesAfter ? ' ▸' : ''}
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-[10px] font-normal leading-none">
            <span className="truncate">{label}</span>
            <span aria-hidden="true" className="opacity-60">
              ·
            </span>
            <span className="whitespace-nowrap">
              {reservation.status === 'PENDING' ? <HoldLeft holdExpiresAt={reservation.holdExpiresAt} /> : `${reservation.nights} คืน`}
            </span>
          </span>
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
      className="relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-brand"
    >
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          ตารางการจองห้องพักรายคืน ช่วงวันที่เข้าพักนับจากวันเช็คอินถึงก่อนวันเช็คเอาท์
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 w-36 min-w-36 border-b border-r border-line bg-surface px-3 py-2.5 text-left align-bottom"
            >
              <span className="section-label">ห้อง</span>
            </th>
            {days.map((day, index) => {
              const { weekday, date } = shortDay(day)
              const isToday = day === today
              return (
                <th
                  key={day}
                  scope="col"
                  className={`min-w-24 border-b border-l border-line/70 px-2 py-2 text-left align-bottom ${isToday ? 'bg-brand-soft/40' : ''}`}
                >
                  <time dateTime={day} className="block">
                    <span className={`block text-[10px] font-medium uppercase tracking-wide ${isToday ? 'text-brand-dark' : 'text-ink-mute'}`}>
                      {isToday && <span className="sr-only">วันนี้ </span>}
                      {weekday}
                    </span>
                    <span
                      className={`mt-1 inline-flex rounded-md px-1.5 py-0.5 text-[12.5px] font-semibold leading-tight ${
                        isToday ? 'bg-brand text-white' : 'text-ink'
                      }`}
                    >
                      {date}
                    </span>
                    <span className="mt-1 block text-[10px] font-normal text-ink-mute">{freePerDay[index]} ว่าง</span>
                  </time>
                </th>
              )
            })}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.code}>
            <tr>
              <th scope="colgroup" colSpan={colCount} className="border-b border-line bg-canvas px-2 py-1.5 pt-3 text-left">
                <span className="sticky left-2 inline-flex items-center rounded-md bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-soft shadow-card ring-1 ring-line">
                  {`${group.name} (${group.rooms.length} ห้อง)`}
                </span>
              </th>
            </tr>
            {group.rooms.map((room) => {
              const stays = byRoom.get(room.id) ?? []
              const current = stays.find((r) => r.status === 'CHECKED_IN' && r.checkIn <= today && today < r.checkOut)
              return (
                <tr key={room.id} className="group/row">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-b border-r border-line bg-surface px-3 py-2 text-left align-middle font-normal"
                  >
                    <span className="block text-[13px] font-semibold leading-tight">{room.roomNumber}</span>
                    <span className="mt-1 block text-[10.5px] leading-tight">
                      <RoomStatus room={room} inHouse={Boolean(current)} leavesToday={current?.checkOut === today} />
                    </span>
                  </th>
                  {buildSegments(days, stays).map((seg, index) =>
                    seg.kind === 'free' ? (
                      <td
                        key={`${room.id}-free-${seg.day}`}
                        className={`border-b border-l border-line/70 p-1 align-middle ${seg.day === today ? 'bg-brand-soft/30' : ''}`}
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
