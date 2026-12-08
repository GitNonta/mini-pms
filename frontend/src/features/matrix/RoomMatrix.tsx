import { useEffect, useState } from 'react'
import type { Reservation, ReservationStatus, Room } from '../../api/types'
import { BanIcon, BrushIcon, CheckIcon, PlusIcon } from '../../components/icons'
import { formatDate } from '../../lib/date'
import { OPERATIONAL_LABEL, RESERVATION_LABEL } from '../../lib/labels'
import { buildSegments, groupRooms, indexByRoom } from '../../lib/matrix'

const BOOKED_STYLE: Record<Exclude<ReservationStatus, 'CANCELLED'>, string> = {
  // ยังไม่ยืนยัน: เส้นประสีเหลืองอำพัน การถือห้องจึงไม่ดูเหมือนการจองที่ยืนยันแล้ว
  PENDING: 'border-dashed border-warn/45 bg-warn-soft text-warn hover:shadow-lift',
  CONFIRMED: 'border-book-line bg-book text-book-ink hover:shadow-lift',
  CHECKED_IN: 'border-stay-line bg-stay text-stay-ink hover:shadow-lift',
  CHECKED_OUT: 'border-past-line bg-past text-past-ink hover:shadow-lift',
}

/** คำย่อวันภาษาไทย เรียงตาม getUTCDay(): อา..ส */
const DAY_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']

function shortDay(day: string): { weekday: string; short: string; date: string } {
  const label = formatDate(day) // เช่น "27 ธ.ค. 2569"
  const [d, m] = label.split(' ')
  const at = new Date(`${day}T00:00:00Z`)
  const weekday = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short' }).format(at)
  return { weekday, short: DAY_SHORT[at.getUTCDay()], date: `${d} ${m}` }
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

/** "เหลือ 12 น." สำหรับการถือห้อง แต่ละบล็อกที่รอยืนยันเดินเวลาเอง และการถือห้องมีน้อยกับสั้น */
function holdLeft(holdExpiresAt: string | null, now: number): string {
  if (!holdExpiresAt) return 'รอยืนยัน'
  const minutes = Math.ceil((Date.parse(holdExpiresAt) - now) / 60_000)
  return minutes > 0 ? `เหลือ ${minutes} น.` : 'หมดเวลาแล้ว'
}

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
  compact,
  onDragStartBooking,
  onDragEndBooking,
}: {
  reservation: Reservation
  span: number
  continuesBefore: boolean
  continuesAfter: boolean
  onSelect: (r: Reservation) => void
  compact: boolean
  onDragStartBooking?: (r: Reservation) => void
  onDragEndBooking?: () => void
}) {
  if (reservation.status === 'CANCELLED') return null
  const label = RESERVATION_LABEL[reservation.status]
  // เฉพาะ CONFIRMED/PENDING ที่แก้ไขได้ตามสัญญา (4.8) จึงลากไปห้องอื่นได้
  const movable = reservation.status === 'CONFIRMED' || reservation.status === 'PENDING'
  // แถบแคบ (span = 1) แสดงเฉพาะสถานะแบบย่อ เพราะชื่อแขกใส่ไม่ลง — แถบอื่นแสดงให้ครบทุกบรรทัด
  const meta = `${reservation.nights} คืน`
  return (
    <td colSpan={span} className={`border-b border-line align-middle ${compact ? 'p-0.5' : 'p-1'}`}>
      <button
        type="button"
        onClick={() => onSelect(reservation)}
        {...(movable
          ? {
              draggable: true,
              onDragStart: () => onDragStartBooking?.(reservation),
              onDragEnd: () => onDragEndBooking?.(),
            }
          : {})}
        aria-label={`ห้อง ${reservation.room.roomNumber} ${reservation.guestName} ${label} เข้าพัก ${reservation.checkIn} ออก ${reservation.checkOut} เปิดรายละเอียด`}
        title={`${reservation.guestName} · ${reservation.checkIn} → ${reservation.checkOut} · ${label}${movable ? ' · ลากไปห้องว่างประเภทเดียวกันเพื่อย้ายห้อง' : ''}`}
        className={`flex w-full items-center gap-2 overflow-hidden rounded-lg border text-left transition-[background-color,box-shadow] duration-150 ${BOOKED_STYLE[reservation.status]} ${
          compact ? 'min-h-7 px-1 py-0.5' : 'min-h-10 px-2 py-1'
        } ${continuesBefore ? 'rounded-l-none border-l-0 pl-1' : ''} ${continuesAfter ? 'rounded-r-none border-r-0 pr-1' : ''}`}
      >
        {!compact && (
          <span
            aria-hidden="true"
            className="grid size-6 shrink-0 place-items-center rounded-full bg-white/75 text-[9px] font-semibold uppercase"
          >
            {reservation.guestName.trim().charAt(0)}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-semibold leading-tight ${compact ? 'text-[10px]' : 'text-[11.5px]'}`}>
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
              {reservation.status === 'PENDING' ? <HoldLeft holdExpiresAt={reservation.holdExpiresAt} /> : meta}
            </span>
          </span>
        </span>
      </button>
    </td>
  )
}

/**
 * ช่องว่างในตาราง: คลิกเพื่อเปิดสร้างการจอง (ห้อง+วันที่เติมให้) และเป็นจุดวางแถบการจองเพื่อย้ายห้อง
 * เมื่อมีการจองถูกลากอยู่ (dropReady) ช่องจะไฮไลต์และรับ onDrop แทนการคลิกสร้าง
 */
function FreeCell({
  seg,
  room,
  today,
  compact,
  dropReady,
  dragging,
  onCreate,
  onDropped,
}: {
  seg: { kind: 'free'; day: string }
  room: Room
  today: string
  compact: boolean
  dropReady: boolean
  dragging: Reservation | null
  onCreate?: (room: Room, day: string) => void
  onDropped?: (reservation: Reservation, room: Room) => void
}) {
  const [hover, setHover] = useState(false)
  const day = seg.day
  const active = dropReady && onDropped !== undefined && dragging !== null

  return (
    <td
      key={`${room.id}-free-${day}`}
      data-testid={`free-cell-${room.roomNumber}-${day}`}
      onDragOver={
        active
          ? (event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              setHover(true)
            }
          : undefined
      }
      onDragLeave={active ? () => setHover(false) : undefined}
      onDrop={
        active
          ? (event) => {
              event.preventDefault()
              setHover(false)
              onDropped?.(dragging, room)
            }
          : undefined
      }
      className={`border-b border-l border-line/70 align-middle transition-colors ${compact ? 'p-0.5' : 'p-1'} ${
        day === today ? 'bg-brand-soft/30' : ''
      } ${active && hover ? 'bg-brand-soft ring-2 ring-inset ring-brand' : ''}`}
    >
      {onCreate ? (
        <button
          type="button"
          disabled={active}
          onClick={() => onCreate(room, day)}
          aria-label={`สร้างการจองห้อง ${room.roomNumber} คืนวันที่ ${day}`}
          title={`สร้างการจองห้อง ${room.roomNumber} คืนวันที่ ${day}`}
          className="grid h-full w-full place-items-center rounded-md text-transparent transition-colors hover:bg-brand-soft/70 hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
        >
          <PlusIcon size={compact ? 11 : 13} aria-hidden="true" />
          <span className="sr-only">
            {active ? `ว่าง — ปล่อยเพื่อย้ายการจองที่ลากอยู่มาที่ห้อง ${room.roomNumber}` : `สร้างการจองห้อง ${room.roomNumber} คืนวันที่ ${day}`}
          </span>
        </button>
      ) : (
        <span className="sr-only">
          {active ? `ว่าง — ปล่อยเพื่อย้ายการจองที่ลากอยู่มาที่ห้อง ${room.roomNumber}` : 'ว่าง'}
        </span>
      )}
    </td>
  )
}

export default function RoomMatrix({
  rooms,
  reservations,
  days,
  today,
  onSelect,
  onMoveRequest,
  onCreateRequest,
  compact = false,
}: {
  rooms: Room[]
  reservations: Reservation[]
  days: string[]
  today: string
  onSelect: (r: Reservation) => void
  /** ผู้ใช้ลากแถบการจองไปวางบนช่องว่างของห้องอื่นประเภทเดียวกัน — หน้าเป็นคนเปิดป็อปอัปยืนยันก่อนเรียก API (ต่างประเภทห้องลากวางไม่ได้) */
  onMoveRequest?: (reservation: Reservation, room: Room, day: string) => void
  /** ผู้ใช้คลิกช่องว่างเพื่อสร้างการจองเริ่มคืนนั้นของห้องนั้น — หน้าเปิด wizard พร้อมเติมห้อง+วันที่ */
  onCreateRequest?: (room: Room, day: string) => void
  /** ทั้งเดือนในหน้าจอเดียว: คอลัมน์วันบาง ไม่มีบรรทัดวันในสัปดาห์/จำนวนห้องว่าง */
  compact?: boolean
}) {
  const groups = groupRooms(rooms)
  const byRoom = indexByRoom(reservations)
  const colCount = days.length + 1
  const freePerDay = days.map((day) => rooms.filter((room) => !(byRoom.get(room.id) ?? []).some((r) => r.checkIn <= day && day < r.checkOut)).length)
  // สถานะการลากแถบการจอง (ผู้ใช้ลากแถบไปวางบนช่องว่างเพื่อขอย้ายห้อง) — useState ตามสไตล์โค้ดเดิมของไฟล์นี้
  const [dragging, setDragging] = useState<Reservation | null>(null)

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="ตารางห้องพักและการจอง เลื่อนดูได้ทั้งแนวนอนและแนวตั้ง หัวตารางตรึงไว้"
      className="relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-brand lg:max-h-[calc(100dvh-18.5rem)] lg:min-h-56 lg:overflow-auto"
    >
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          ตารางการจองห้องพักรายคืน ช่วงวันที่เข้าพักนับจากวันเช็คอินถึงก่อนวันเช็คเอาท์
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              className={`sticky left-0 top-0 z-30 border-b border-r border-line bg-surface text-left align-bottom ${
                compact ? 'w-28 min-w-28 px-2 py-2' : 'w-32 min-w-32 px-3 py-2.5'
              }`}
            >
              <span className="section-label">ห้อง</span>
            </th>
            {days.map((day, index) => {
              const { weekday, short, date } = shortDay(day)
              const isToday = day === today
              return (
                <th
                  key={day}
                  scope="col"
                  className={`sticky top-0 z-20 border-b border-l border-line/70 text-left align-bottom ${
                    compact ? 'min-w-7 px-0.5 py-1.5' : 'min-w-19 px-2 py-2'
                  } ${isToday ? 'bg-brand-soft' : 'bg-surface'}`}
                >
                  <time dateTime={day} className="block">
                    <span
                      className={`block whitespace-nowrap font-medium uppercase ${isToday ? 'text-brand-dark' : 'text-ink-mute'} ${
                        compact ? 'text-[9px]' : 'text-[10px] tracking-wide'
                      }`}
                    >
                      {isToday && <span className="sr-only">วันนี้ </span>}
                      {compact ? short : weekday}
                    </span>
                    <span
                      className={`mt-1 inline-flex rounded-md font-semibold leading-tight ${
                        compact ? 'px-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[12.5px]'
                      } ${isToday ? 'bg-brand text-white' : 'text-ink'}`}
                    >
                      {compact ? formatDate(day).split(' ')[0] : date}
                    </span>
                    {!compact && <span className="mt-1 block text-[10px] font-normal text-ink-mute">{freePerDay[index]} ว่าง</span>}
                  </time>
                </th>
              )
            })}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.code}>
            <tr>
              <th scope="colgroup" colSpan={colCount} className="border-b border-line bg-canvas px-2 py-1 pt-2 text-left">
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
                    className={`sticky left-0 z-10 border-b border-r border-line bg-surface text-left align-middle font-normal ${
                      compact ? 'px-2 py-1' : 'px-3 py-2'
                    }`}
                  >
                    <span className={`block font-semibold leading-tight ${compact ? 'text-[12px]' : 'text-[13px]'}`}>{room.roomNumber}</span>
                    <span className={`mt-1 block leading-tight ${compact ? 'text-[9.5px]' : 'text-[10.5px]'}`}>
                      <RoomStatus room={room} inHouse={Boolean(current)} leavesToday={current?.checkOut === today} />
                    </span>
                  </th>
                  {buildSegments(days, stays).map((seg, index) =>
                    seg.kind === 'free' ? (
                      <FreeCell
                        key={`${room.id}-free-${seg.day}`}
                        seg={seg}
                        room={room}
                        today={today}
                        compact={compact}
                        dragging={dragging}
                        dropReady={Boolean(onMoveRequest && dragging && dragging.room.id !== room.id && dragging.room.roomType === room.roomType.code)}
                        onCreate={onCreateRequest}
                        onDropped={onMoveRequest ? (r, target) => onMoveRequest(r, target, seg.day) : undefined}
                      />
                    ) : (
                      <BookedCell
                        key={`${room.id}-${seg.reservation.id}-${index}`}
                        {...seg}
                        onSelect={onSelect}
                        onDragStartBooking={onMoveRequest ? () => setDragging(seg.reservation) : undefined}
                        onDragEndBooking={onMoveRequest ? () => setDragging(null) : undefined}
                        compact={compact}
                      />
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
