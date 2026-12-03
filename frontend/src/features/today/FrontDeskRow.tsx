import { useState } from 'react'
import { ApiError } from '../../api/client'
import { useSetReservationStatus } from '../../api/mutations'
import type { HousekeepingStatus, Reservation, Room } from '../../api/types'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { formatDate } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { HOUSEKEEPING_LABEL } from '../../lib/labels'
import { formatTHB } from '../../lib/money'

export type RowAction = 'check-in' | 'check-out'

const CONFIG = {
  'check-in': { status: 'CHECKED_IN', label: 'เช็คอิน', done: 'เช็คอินห้อง' },
  'check-out': { status: 'CHECKED_OUT', label: 'เช็คเอาท์', done: 'เช็คเอาท์ห้อง' },
} as const

/** ROOM_NOT_READY carries the room number and cleanliness in error.details (API_CONTRACT 4.9); show them, not a generic text. */
function errorText(err: unknown, reservation: Reservation): string {
  if (err instanceof ApiError && err.code === 'ROOM_NOT_READY') {
    const roomNumber = typeof err.details.roomNumber === 'string' ? err.details.roomNumber : reservation.room.roomNumber
    const hk = err.details.housekeepingStatus
    const state = typeof hk === 'string' && hk in HOUSEKEEPING_LABEL ? HOUSEKEEPING_LABEL[hk as HousekeepingStatus] : 'ไม่ทราบสถานะ'
    return `เช็คอินไม่ได้: ห้อง ${roomNumber} ยังไม่พร้อม (ความสะอาด: ${state}) การจองยังเป็น “จองแล้ว”`
  }
  return describeError(err)
}

interface Props {
  reservation: Reservation
  room?: Room
  action: RowAction
  onDone: (message: string) => void
}

export default function FrontDeskRow({ reservation, room, action, onDone }: Props) {
  const cfg = CONFIG[action]
  const [error, setError] = useState<unknown>(null)
  const mutation = useSetReservationStatus()

  const run = () => {
    setError(null)
    mutation.mutate(
      { id: reservation.id, status: cfg.status },
      {
        onSuccess: () => onDone(`${cfg.done} ${reservation.room.roomNumber} (${reservation.guestName}) สำเร็จ`),
        onError: setError,
      },
    )
  }

  return (
    <li className="rounded border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="min-w-16 text-lg font-semibold">
          <span className="sr-only">ห้อง </span>
          {reservation.room.roomNumber}
        </p>
        <div className="min-w-48 flex-1">
          <p className="font-medium">{reservation.guestName}</p>
          <p className="text-sm text-slate-600">
            {formatDate(reservation.checkIn)} – {formatDate(reservation.checkOut)} · {reservation.nights} คืน · {reservation.guestCount} คน · {formatTHB(reservation.totalAmount)}
          </p>
        </div>
        <div className="text-sm">
          <span className="mr-1 text-slate-600">ห้อง:</span>
          {room ? <HousekeepingBadge status={room.housekeepingStatus} /> : <span className="text-slate-600">ไม่ทราบสถานะ</span>}
        </div>
        <button
          type="button"
          onClick={run}
          disabled={mutation.isPending}
          aria-label={`${cfg.label}ห้อง ${reservation.room.roomNumber} ${reservation.guestName}`}
          className="rounded border border-slate-900 bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {mutation.isPending ? 'กำลังดำเนินการ…' : cfg.label}
        </button>
      </div>
      {error != null && (
        <p role="alert" className="mt-2 rounded border border-red-400 bg-red-50 p-2 text-sm font-medium text-red-900">
          {errorText(error, reservation)}
        </p>
      )}
    </li>
  )
}
