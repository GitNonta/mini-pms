import { useState } from 'react'
import { useReservations, useRooms } from '../../api/queries'
import type { Reservation, Room, RoomTypeCode } from '../../api/types'
import { useCreateBooking } from '../../components/CreateBooking'
import PageHeader from '../../components/PageHeader'
import { CalendarDayIcon } from '../../components/calendarIcons'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon } from '../../components/icons'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { addDays, isValidDate, todayAtHotel } from '../../lib/date'
import { addMonths, buildMonthDays, monthStart, roomRanges, sortRooms } from '../../lib/matrix'
import ReservationDialog from '../reservations/ReservationDialog'
import RoomMatrix from './RoomMatrix'

/** The calendar refreshes itself so a booking made at another desk shows up without a manual reload. */
export const MATRIX_REFRESH_MS = 2 * 60 * 1000

type DialogState = { reservation: Reservation } | { room: Room; checkIn: string } | null

const TYPE_ORDER: RoomTypeCode[] = ['STANDARD', 'DELUXE', 'SUITE']

/** "ธันวาคม 2569": month name plus the Buddhist year, formatted the way the rest of the app formats dates. */
function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}T00:00:00Z`))
}

export default function MatrixPage() {
  const openCreate = useCreateBooking()
  const [month, setMonth] = useState(() => monthStart(todayAtHotel()))
  const [typeCode, setTypeCode] = useState<'ALL' | RoomTypeCode>('ALL')
  const [rangeKey, setRangeKey] = useState('ALL')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [notice, setNotice] = useState('')

  const today = todayAtHotel()
  const currentMonth = monthStart(today)
  const viewMonth = isValidDate(month) ? month : currentMonth
  const days = buildMonthDays(viewMonth)
  const to = addDays(days[days.length - 1], 1) // exclusive end

  const rooms = useRooms({ refetchInterval: MATRIX_REFRESH_MS })
  const reservations = useReservations({ from: viewMonth, to }, { refetchInterval: MATRIX_REFRESH_MS })

  const error = rooms.error ?? reservations.error
  const roomList = rooms.data
  const reservationList = reservations.data
  const retry = () => {
    void rooms.refetch()
    void reservations.refetch()
  }

  const allRooms = sortRooms(roomList ?? [])
  const ranges = roomRanges(allRooms)
  const range = ranges.find((r) => r.key === rangeKey)
  const inRange = (room: Room) => {
    if (!range) return true
    const n = Number.parseInt(room.roomNumber, 10)
    return !Number.isNaN(n) && String(Math.floor(n / 100)) === range.key
  }
  const rangedRooms = allRooms.filter(inRange)
  const typeTabs = TYPE_ORDER.flatMap((code) => {
    const matching = allRooms.filter((r) => r.roomType.code === code)
    return matching.length ? [{ code, name: matching[0].roomType.name, count: rangedRooms.filter((r) => r.roomType.code === code).length }] : []
  })
  const visibleRooms = rangedRooms.filter((r) => typeCode === 'ALL' || r.roomType.code === typeCode)

  const tabClass = (on: boolean) =>
    `inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium tabular-nums transition-colors ${
      on ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-ink-soft hover:border-ink-mute hover:text-ink'
    }`

  return (
    <section aria-labelledby="matrix-title">
      <PageHeader
        id="matrix-title"
        title="ตารางห้องว่าง"
        subtitle="อัปเดตอัตโนมัติทุก 2 นาที"
        icon={<CalendarDayIcon day={Number(today.slice(8))} size={30} />}
        actions={
          <button type="button" onClick={openCreate} className="btn btn-primary">
            <PlusIcon size={15} />
            เพิ่มการจอง
          </button>
        }
      />

      <p aria-live="polite" className="mb-2 min-h-5 text-sm font-medium text-ok">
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
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="relative">
              <select
                aria-label="ช่วงห้อง"
                value={rangeKey}
                onChange={(e) => setRangeKey(e.target.value)}
                className="h-7 appearance-none rounded-md border border-line-strong bg-surface pl-2.5 pr-7 text-xs font-medium text-ink hover:border-ink-mute"
              >
                <option value="ALL">ทุกห้อง</option>
                {ranges.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
              <ChevronDownIcon size={13} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ink-mute" />
            </div>

            <div role="group" aria-label="ประเภทห้อง" className="flex flex-wrap items-center gap-1.5">
              <button type="button" aria-pressed={typeCode === 'ALL'} onClick={() => setTypeCode('ALL')} className={tabClass(typeCode === 'ALL')}>
                ทั้งหมด ({rangedRooms.length})
              </button>
              {typeTabs.map((tab) => (
                <button
                  key={tab.code}
                  type="button"
                  aria-pressed={typeCode === tab.code}
                  onClick={() => setTypeCode(tab.code)}
                  className={tabClass(typeCode === tab.code)}
                >
                  {tab.name} ({tab.count})
                </button>
              ))}
            </div>

            <div className="ml-auto flex items-center gap-2">
              {viewMonth !== currentMonth && (
                <button type="button" onClick={() => setMonth(currentMonth)} className="btn btn-quiet h-7 rounded-full px-3 text-xs">
                  เดือนนี้
                </button>
              )}
              <div className="flex items-center gap-1 rounded-full bg-canvas px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => setMonth(addMonths(viewMonth, -1))}
                  aria-label="เดือนก่อนหน้า"
                  className="btn-icon size-6 rounded-full border-0 bg-transparent"
                >
                  <ChevronLeftIcon size={14} />
                </button>
                <span aria-live="polite" className="min-w-52 text-center text-xs font-semibold text-ink-soft">
                  {days.length} วัน ของเดือน {monthLabel(viewMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => setMonth(addMonths(viewMonth, 1))}
                  aria-label="เดือนถัดไป"
                  className="btn-icon size-6 rounded-full border-0 bg-transparent"
                >
                  <ChevronRightIcon size={14} />
                </button>
              </div>
            </div>
          </div>

          {reservationList.length === 0 && (
            <p role="status" className="mb-2 text-sm text-ink-soft">
              ไม่มีการจองในเดือนนี้ ทุกห้องว่างตามตาราง
            </p>
          )}

          {visibleRooms.length === 0 ? (
            <div className="card">
              <EmptyState title="ไม่พบห้องที่ตรงกับตัวกรอง">ลองเปลี่ยนประเภทห้องหรือช่วงห้อง</EmptyState>
            </div>
          ) : (
            <RoomMatrix
              rooms={visibleRooms}
              reservations={reservationList}
              days={days}
              today={today}
              onSelect={(reservation) => setDialog({ reservation })}
              onAdd={(room, checkIn) => setDialog({ room, checkIn })}
            />
          )}

          <p className="mt-3 text-[11px] leading-relaxed text-ink-mute">
            สถานะการจอง (จองแล้ว / เข้าพักอยู่ / เช็คเอาท์แล้ว) แยกจากสถานะความสะอาดของห้อง ช่องว่างไม่ได้แปลว่าพร้อมเช็คอิน
            ห้องต้องสะอาดและเปิดให้บริการด้วย
          </p>
        </>
      )}

      {dialog && roomList && (
        <ReservationDialog
          key={'reservation' in dialog ? dialog.reservation.id : `${dialog.room.id}-${dialog.checkIn}`}
          reservation={'reservation' in dialog ? dialog.reservation : undefined}
          defaults={'room' in dialog ? { roomId: String(dialog.room.id), checkIn: dialog.checkIn, checkOut: addDays(dialog.checkIn, 1) } : undefined}
          rooms={roomList}
          onClose={() => setDialog(null)}
          onSaved={setNotice}
        />
      )}
    </section>
  )
}
