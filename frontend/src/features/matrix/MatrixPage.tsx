import { useState } from 'react'
import { useReservations, useRooms } from '../../api/queries'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { addDays, isValidDate, todayAtHotel } from '../../lib/date'
import { buildDays } from '../../lib/matrix'
import type { Reservation } from '../../api/types'
import ReservationDialog from '../reservations/ReservationDialog'
import RoomMatrix from './RoomMatrix'

type DialogState = { reservation?: Reservation } | null

const RANGES = [7, 14, 30]

export default function MatrixPage() {
  const [from, setFrom] = useState(() => todayAtHotel())
  const [count, setCount] = useState(14)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [notice, setNotice] = useState('')
  const validFrom = isValidDate(from) ? from : todayAtHotel()
  const to = addDays(validFrom, count) // exclusive end: the matrix shows nights from..to-1

  const rooms = useRooms()
  const reservations = useReservations({ from: validFrom, to })

  const error = rooms.error ?? reservations.error
  const roomList = rooms.data
  const reservationList = reservations.data
  const retry = () => {
    void rooms.refetch()
    void reservations.refetch()
  }

  return (
    <section aria-labelledby="matrix-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 id="matrix-title" className="text-xl font-semibold">
          ตารางห้องว่าง
        </h1>
        <button
          type="button"
          disabled={!roomList}
          onClick={() => setDialog({})}
          className="rounded border border-slate-900 bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          สร้างการจอง
        </button>
      </div>
      <p aria-live="polite" className="mb-3 min-h-5 text-sm font-medium text-emerald-900">
        {notice}
      </p>

      <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()}>
        <div>
          <label htmlFor="matrix-from" className="block text-sm font-medium">เริ่มวันที่</label>
          <input id="matrix-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 rounded border border-slate-400 bg-white px-2 py-1.5" />
        </div>
        <div>
          <label htmlFor="matrix-count" className="block text-sm font-medium">จำนวนวัน</label>
          <select id="matrix-count" value={count} onChange={(e) => setCount(Number(e.target.value))} className="mt-1 rounded border border-slate-400 bg-white px-2 py-1.5">
            {RANGES.map((n) => (
              <option key={n} value={n}>{n} วัน</option>
            ))}
          </select>
        </div>
        <button type="button" onClick={() => setFrom(addDays(validFrom, -count))} className="rounded border border-slate-400 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100">← ก่อนหน้า</button>
        <button type="button" onClick={() => setFrom(todayAtHotel())} className="rounded border border-slate-400 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100">วันนี้</button>
        <button type="button" onClick={() => setFrom(addDays(validFrom, count))} className="rounded border border-slate-400 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100">ถัดไป →</button>
      </form>

      <p className="mb-3 text-sm text-slate-600">
        สถานะการจอง (จองแล้ว / เข้าพักอยู่ / เช็คเอาท์แล้ว) แยกจากสถานะความสะอาดของห้อง ห้องที่ไม่มีการจองไม่ได้แปลว่าพร้อมเช็คอิน ต้องสะอาดและเปิดให้บริการด้วย
      </p>

      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : !roomList || !reservationList ? (
        <LoadingState label="กำลังโหลดตารางห้อง" />
      ) : roomList.length === 0 ? (
        <EmptyState title="ยังไม่มีข้อมูลห้อง">ตรวจสอบว่า seed ห้องพักในฐานข้อมูลแล้ว</EmptyState>
      ) : (
        <>
          {reservationList.length === 0 && <p role="status" className="mb-3 text-sm text-slate-700">ไม่มีการจองในช่วงวันที่นี้ ทุกห้องว่างตามตาราง</p>}
          <RoomMatrix rooms={roomList} reservations={reservationList} days={buildDays(validFrom, count)} onSelect={(reservation) => setDialog({ reservation })} />
        </>
      )}

      {dialog && roomList && (
        <ReservationDialog
          key={dialog.reservation?.id ?? 'new'}
          reservation={dialog.reservation}
          rooms={roomList}
          defaults={{ checkIn: todayAtHotel() }}
          onClose={() => setDialog(null)}
          onSaved={setNotice}
        />
      )}
    </section>
  )
}
