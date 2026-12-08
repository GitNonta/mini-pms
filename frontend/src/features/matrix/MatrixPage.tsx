import { useState } from 'react'
import { Link } from 'react-router-dom'
import { HOLD_POLL_MS, useReservations, useRooms } from '../../api/queries'
import type { Reservation, ReservationStatus, Room } from '../../api/types'
import PageHeader from '../../components/PageHeader'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, SettingsIcon, SearchIcon, UploadIcon } from '../../components/icons'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { addDays, formatDate, isValidDate, todayAtHotel } from '../../lib/date'
import { useCreateBooking } from '../../components/CreateBooking'
import { RESERVATION_LABEL } from '../../lib/labels'
import { buildDays } from '../../lib/matrix'
import ImportDialog from '../import/ImportDialog'
import ReservationDialog from '../reservations/ReservationDialog'
import MoveReservationDialog from './MoveReservationDialog'
import RoomMatrix from './RoomMatrix'

type DialogState = { reservation: Reservation } | null
type MoveState = { reservation: Reservation; room: Room; day: string } | null

const RANGES = [7, 14, 30]
const STATUS_FILTERS: ReservationStatus[] = ['CHECKED_IN', 'PENDING', 'CONFIRMED', 'CHECKED_OUT']

/** สองวันที่บนทูลบาร์ เช่น "3 ธ.ค. – 9 ธ.ค. 2569" */
function rangeLabel(from: string, count: number): string {
  const last = addDays(from, count - 1)
  const [day, month] = formatDate(from).split(' ')
  return `${day} ${month} – ${formatDate(last)}`
}

export default function MatrixPage() {
  const openCreate = useCreateBooking()
  const [from, setFrom] = useState(() => todayAtHotel())
  const [count, setCount] = useState(30)
  const [query, setQuery] = useState('')
  const [statuses, setStatuses] = useState<ReservationStatus[]>(STATUS_FILTERS)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [move, setMove] = useState<MoveState>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const today = todayAtHotel()
  const validFrom = isValidDate(from) ? from : today
  const to = addDays(validFrom, count) // ปลายช่วงแบบไม่รวม: เมทริกซ์แสดงคืนตั้งแต่ from..to-1
  const days = buildDays(validFrom, count)

  const rooms = useRooms()
  // การจองที่ยังรอยืนยันมีเวลาหมดอายุ จึงต้องดึงข้อมูลใหม่เป็นระยะเพื่อให้แถบที่หมดอายุหายไปเอง (ADR-020)
  const reservations = useReservations({ from: validFrom, to }, HOLD_POLL_MS)

  const error = rooms.error ?? reservations.error
  const roomList = rooms.data
  const reservationList = reservations.data
  const retry = () => {
    void rooms.refetch()
    void reservations.refetch()
  }

  const needle = query.trim().toLowerCase()
  const guestRoomIds = new Set(
    (reservationList ?? [])
      .filter((r) => r.guestName.toLowerCase().includes(needle) || r.reservationCode.toLowerCase().includes(needle))
      .map((r) => r.room.id),
  )
  const visibleRooms = (roomList ?? []).filter(
    (room) => !needle || room.roomNumber.toLowerCase().includes(needle) || guestRoomIds.has(room.id),
  )
  const visibleReservations = (reservationList ?? []).filter((r) => statuses.includes(r.status))

  const toggleStatus = (status: ReservationStatus) =>
    setStatuses((current) => (current.includes(status) ? current.filter((s) => s !== status) : [...current, status]))

  return (
    <section aria-labelledby="matrix-title">
      <PageHeader
        id="matrix-title"
        title="ตารางห้องว่าง"
        subtitle="สถานะความสะอาดและกำหนดการเข้าพักของทุกห้อง"
        icon={<CalendarIcon size={20} />}
        actions={
          <Link
            to="/rooms"
            className="btn btn-quiet h-9 text-xs"
            aria-label="จัดการห้องพัก"
            title="แก้ไขเลขห้อง ประเภทห้อง จำนวนแขก และสถานะ"
          >
            <SettingsIcon size={15} />
            จัดการห้องพัก
          </Link>
        }
      />

      {/* Kept mounted so screen readers still hear it, but it takes no room while empty. */}
      <p aria-live="polite" className={notice ? 'mb-3 min-h-5 text-sm font-medium text-ok' : 'sr-only'}>
        {notice}
      </p>

      {error ? (
        <div className="card">
          <ErrorState error={error} onRetry={retry} />
        </div>
      ) : !roomList || !reservationList ? (
        <div className="card">
          <LoadingState label="กำลังโหลดตารางห้อง" />
        </div>
      ) : roomList.length === 0 ? (
        <div className="card">
          <EmptyState title="ยังไม่มีข้อมูลห้อง">ตรวจสอบว่า seed ห้องพักในฐานข้อมูลแล้ว</EmptyState>
        </div>
      ) : (
        <>
          <div className="card mb-3 flex flex-wrap items-center gap-2 p-2.5">
            <div className="relative min-w-44 flex-1 sm:max-w-60">
              <SearchIcon size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-mute" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="ค้นหาห้องหรือแขก"
                placeholder="ค้นหาห้องหรือแขก"
                className="field h-9 pl-9 text-[13px]"
              />
            </div>

            <input
              id="matrix-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="เริ่มวันที่"
              className="field h-9 w-auto text-xs text-ink-soft"
            />
            <button type="button" onClick={() => setFrom(today)} className="btn btn-quiet h-9 text-xs">
              วันนี้
            </button>

            <div className="flex items-center gap-1 rounded-md border border-line bg-surface p-0.5">
              <button
                type="button"
                onClick={() => setFrom(addDays(validFrom, -count))}
                aria-label="ช่วงก่อนหน้า"
                className="btn-icon border-0 bg-transparent"
              >
                <ChevronLeftIcon size={15} />
              </button>
              <span className="min-w-36 text-center text-xs font-medium">{rangeLabel(validFrom, count)}</span>
              <button
                type="button"
                onClick={() => setFrom(addDays(validFrom, count))}
                aria-label="ช่วงถัดไป"
                className="btn-icon border-0 bg-transparent"
              >
                <ChevronRightIcon size={15} />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {STATUS_FILTERS.map((status) => {
                const on = statuses.includes(status)
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleStatus(status)}
                    className={on ? 'chip chip-on' : 'chip'}
                  >
                    {RESERVATION_LABEL[status]}
                  </button>
                )
              })}
            </div>

            <button type="button" onClick={() => setImportOpen(true)} className="btn btn-quiet h-9 text-xs">
              <UploadIcon size={15} />
              นำเข้า CSV
            </button>

            <div role="group" aria-label="จำนวนวัน" className="ml-auto flex items-center gap-0.5 rounded-lg bg-canvas p-0.5">
              {RANGES.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={count === n}
                  onClick={() => setCount(n)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    count === n ? 'bg-surface text-ink shadow-card' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {n} วัน
                </button>
              ))}
            </div>
          </div>

          {reservationList.length === 0 && (
            <p role="status" className="mb-3 text-sm text-ink-soft">
              ไม่มีการจองในช่วงวันที่นี้ ทุกห้องว่างตามตาราง
            </p>
          )}

          {visibleRooms.length === 0 ? (
            <div className="card">
              <EmptyState title="ไม่พบห้องที่ตรงกับคำค้น">ลองล้างคำค้นหรือเปลี่ยนช่วงวันที่</EmptyState>
            </div>
          ) : (
            <div className="card overflow-hidden">
              <RoomMatrix
                rooms={visibleRooms}
                reservations={visibleReservations}
                days={days}
                today={today}
                onSelect={(reservation) => setDialog({ reservation })}
                onMoveRequest={(reservation, room, day) => setMove({ reservation, room, day })}
                onCreateRequest={(room, day) => openCreate({ roomId: room.id, checkIn: day, checkOut: addDays(day, 1) })}
                compact={count > 14}
              />
            </div>
          )}

          <p className="mt-3 text-[11px] leading-relaxed text-ink-mute">
            สถานะการจอง (รอยืนยัน / จองแล้ว / เข้าพักอยู่ / เช็คเอาท์แล้ว) แยกจากสถานะความสะอาดของห้อง ห้องที่ไม่มีการจองไม่ได้แปลว่าพร้อมเช็คอิน
            ต้องสะอาดและเปิดให้บริการด้วย
          </p>
        </>
      )}

      {importOpen && (
        <ImportDialog
          onClose={() => setImportOpen(false)}
          onImported={(message) => {
            setNotice(message)
            void rooms.refetch()
            void reservations.refetch()
          }}
        />
      )}

      {dialog && roomList && (
        <ReservationDialog
          key={dialog.reservation.id}
          reservation={dialog.reservation}
          rooms={roomList}
          onClose={() => setDialog(null)}
          onSaved={setNotice}
        />
      )}

      {move && roomList && (
        <MoveReservationDialog
          key={`${move.reservation.id}-${move.room.id}-${move.day}`}
          reservation={move.reservation}
          room={move.room}
          day={move.day}
          rooms={roomList}
          onClose={() => setMove(null)}
          onSaved={setNotice}
        />
      )}
    </section>
  )
}
